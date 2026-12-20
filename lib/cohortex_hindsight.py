"""Cohortex extensions for a self-hosted Hindsight server.

Loaded by the server through HINDSIGHT_API_HTTP_EXTENSION,
HINDSIGHT_API_MCP_EXTENSION and HINDSIGHT_API_OPERATION_VALIDATOR_EXTENSION.
The HTTP routes serve the session hooks. The MCP extension replaces the
agent-facing recall tool with one whose whole response fits the caller's token
budget and wraps reflect so both leave session transcripts out by default. The
operation validator refuses deleting or clearing a bank. An idle timer stops
the server when no session is open, no request is running or recent and no save
is pending. Corrections use Hindsight's own tools: retain with the same
document_id replaces a document, and invalidate_memory retires one fact.
"""

import asyncio
import hashlib
import json
import logging
import os
import re
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastmcp.server.middleware import Middleware

from hindsight_api.api.mcp import (
    _get_mcp_tools,
    get_current_api_key,
    get_current_api_key_id,
    get_current_bank_id,
    get_current_extra_headers,
    get_current_mcp_authenticated,
    get_current_tenant_id,
)
from hindsight_api.engine.response_models import VALID_RECALL_FACT_TYPES, Budget
from hindsight_api.engine.stored_dates import is_placeholder_date
from hindsight_api.engine.search.tags import TagsMatch
from hindsight_api.extensions import HttpExtension, MCPExtension, OperationValidationError
from hindsight_api.extensions.operation_validator import (
    BankWriteOperation,
    OperationValidatorExtension,
    ValidationResult,
)
from hindsight_api.mcp_tools import (
    _TAG_GROUP_LIST_ADAPTER,
    MCPToolsConfig,
    _error_json,
    _get_request_context,
    _resolve_bank,
    _tool_annotations,
    parse_timestamp,
)
from hindsight_api.models import RequestContext

HOME = Path(__file__).resolve().parent
logger = logging.getLogger(__name__)
IDLE_SECONDS = int(os.environ.get("COHORTEX_MEMORY_IDLE_SECONDS", "600"))
STALE_SESSION_SECONDS = 2 * 60 * 60
# A request still marked running after this long lost its completion hook; it stops holding the server up.
RUNNING_LIMIT_SECONDS = 60 * 60
# Deleting or clearing a bank destroys its history; corrections use delete_document or invalidate_memory.
REFUSED_TOOLS = frozenset({"delete_bank", "clear_memories"})
CHECKPOINT_DAYS = 14
RECALL_TOKENS = 1500
GLOBAL_BANK = "global"
INJECTED = re.compile(r"<cohortex-memory>.*?</cohortex-memory>", re.S)
# Raw transcripts crowd distilled records out of the top results, so recall and reflect leave them
# out unless the caller's tag filter names kind:transcript.
TRANSCRIPT_TAG = "kind:transcript"
NO_TRANSCRIPTS = [{"not": {"tags": [TRANSCRIPT_TAG], "match": "any_strict"}}]
# Each append re-reads its whole document, so a long session rolls over to a new transcript document.
TRANSCRIPT_SEGMENT_CHARS = 200_000
# Writes are stored as chunks (HINDSIGHT_API_RETAIN_EXTRACTION_MODE=chunks). The tidy pass re-extracts
# settled documents with the LLM under this bank strategy, one at a time, while no save is waiting.
TIDY_STRATEGY = "tidy"
TIDY_CONFIG = {"retain_extraction_mode": "concise"}
TIDY_SETTLE_SECONDS = 600
TIDY_FIRST = ("kind:decision", "kind:note", "kind:evidence", "kind:preference")


def _ctx():
    return RequestContext(internal=True)


def _clean_path(value):
    value = str(value or "")
    return value[4:] if value.startswith("\\\\?\\") else value


def _git(cwd, *args):
    try:
        done = subprocess.run(
            ["git", "-C", cwd, *args],
            capture_output=True,
            text=True,
            timeout=5,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout.strip() if done.returncode == 0 else ""


def _slug(value):
    value = re.sub(r"\.git$", "", value.strip().rstrip("/"))
    value = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return value or GLOBAL_BANK


def _aliases():
    try:
        return json.loads((HOME / "banks.json").read_text(encoding="utf-8")).get("aliases", {})
    except (OSError, ValueError):
        return {}


def resolve_bank(cwd):
    """Return (bank, branch) for a working directory, the rule the read-side text states."""
    cwd = _clean_path(cwd)
    if not cwd or not os.path.isdir(cwd):
        return GLOBAL_BANK, ""
    remote = _git(cwd, "remote", "get-url", "origin")
    if remote:
        name = re.split(r"[/:]", remote.rstrip("/"))[-1]
    else:
        top = _git(cwd, "rev-parse", "--show-toplevel")
        name = os.path.basename(top) if top else ""
    if not name:
        return GLOBAL_BANK, ""
    bank = _slug(name)
    bank = _aliases().get(bank, bank)
    branch = _git(cwd, "rev-parse", "--abbrev-ref", "HEAD")
    return bank, "" if branch == "HEAD" else branch


def _process_alive(pid):
    if pid <= 0:
        return False
    if os.name == "nt":
        import ctypes

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        handle = kernel.OpenProcess(0x1000, False, pid)  # PROCESS_QUERY_LIMITED_INFORMATION
        if not handle:
            return ctypes.get_last_error() == 5  # access denied: the process exists
        try:
            code = ctypes.c_ulong()
            return bool(kernel.GetExitCodeProcess(handle, ctypes.byref(code))) and code.value == 259  # STILL_ACTIVE
        finally:
            kernel.CloseHandle(handle)
    try:
        os.kill(pid, 0)
    except PermissionError:
        return True
    except OSError:
        return False
    return True


def _session_open(entry, now):
    """A session stays open while its host process runs; with no known process, until it has been quiet for STALE_SESSION_SECONDS."""
    pid = entry.get("pid", 0)
    if pid > 0:
        return _process_alive(pid)
    return now - entry.get("seen", now) <= STALE_SESSION_SECONDS


def _session_of(host, body):
    if host == "copilot":
        return body.get("sessionId") or ""
    return body.get("session_id") or body.get("sessionId") or ""


def _transcript_turns(host, path, start):
    """Return (turns, next_line) for transcript lines after `start`."""
    turns = []
    lines = 0
    try:
        with open(_clean_path(path), encoding="utf-8", errors="replace") as handle:
            for lines, line in enumerate(handle, 1):
                if lines <= start:
                    continue
                try:
                    event = json.loads(line)
                except ValueError:
                    continue
                turn = _turn(host, event)
                if turn:
                    turns.append(turn)
    except OSError:
        return [], start
    return turns, lines


def _turn(host, event):
    if host == "copilot":
        kind = event.get("type")
        data = event.get("data") or {}
        if kind == "user.message":
            if data.get("source") in ("system", "memory"):
                return None
            role = "user"
        elif kind == "assistant.message":
            role = "assistant"
        else:
            return None
        text = data.get("content")
        stamp = event.get("timestamp")
    else:
        message = event.get("message") or {}
        role = message.get("role")
        if event.get("type") not in ("user", "assistant") or role not in ("user", "assistant"):
            return None
        text = message.get("content")
        if isinstance(text, list):
            text = "\n".join(part.get("text", "") for part in text if isinstance(part, dict) and part.get("type") == "text")
        stamp = event.get("timestamp")
    if not isinstance(text, str):
        return None
    text = INJECTED.sub("", text).strip()
    return {"role": role, "text": text, "time": stamp} if text else None


class _Activity:
    """Agent requests that keep the server up: when the last one arrived and which are still running.

    The HTTP, MCP and validator extensions are separate instances in one process and share this record.
    """

    def __init__(self):
        self.last = time.monotonic()
        self.running = {}

    def touch(self):
        self.last = time.monotonic()

    def begin(self, key=None):
        key = object() if key is None else key
        now = time.monotonic()
        count, started = self.running.get(key, (0, now))
        self.running[key] = (count + 1, started)
        self.last = now
        return key

    def end(self, key):
        count, started = self.running.pop(key, (0, 0))
        if count > 1:
            self.running[key] = (count - 1, started)
        self.touch()

    def busy(self, now):
        for key, (_, started) in list(self.running.items()):
            if now - started > RUNNING_LIMIT_SECONDS:
                self.running.pop(key, None)
        return bool(self.running)


ACTIVITY = _Activity()


async def _tracked():
    key = ACTIVITY.begin()
    try:
        yield
    finally:
        ACTIVITY.end(key)


class _State:
    def __init__(self):
        self.sessions = {}
        self.locks = {}
        self.offsets_dir = HOME / "state"
        self.offsets_dir.mkdir(exist_ok=True)

    def touch(self, key=None, info=None):
        ACTIVITY.touch()
        if key:
            entry = self.sessions.setdefault(key, {})
            entry.update(info or {})
            entry["seen"] = ACTIVITY.last

    def drop(self, key):
        self.sessions.pop(key, None)
        ACTIVITY.touch()

    def lock(self, key):
        return self.locks.setdefault(key, asyncio.Lock())

    def _offset_file(self, key):
        return self.offsets_dir / (hashlib.sha256(key.encode()).hexdigest()[:32] + ".json")

    def offset(self, key):
        try:
            saved = json.loads(self._offset_file(key).read_text())
            line = int(saved.get("line", 0))
            # A session saved before segments existed may already have a large document: start a new one.
            legacy = "chars" not in saved and line > 0
            return {"line": line, "segment": 1 if legacy else int(saved.get("segment", 0)),
                    "chars": int(saved.get("chars", 0))}
        except (OSError, ValueError, AttributeError):
            return {"line": 0, "segment": 0, "chars": 0}

    def set_offset(self, key, saved):
        self._offset_file(key).write_text(json.dumps(saved))


async def pending_saves(memory):
    page = await memory.list_banks(limit=1000, request_context=_ctx())
    for bank in page.get("banks", []):
        bank_id = bank.get("bank_id") or bank.get("id")
        for status in ("pending", "processing"):
            found = await memory.list_operations(bank_id, status=status, limit=1, request_context=_ctx())
            if found.get("total", 0):
                return True
    return False


async def stop_server(memory):
    try:
        await memory.close()
    finally:
        os._exit(0)


async def session_context(memory, bank, branch, session, readside=True):
    if not readside:
        return ""
    parts = [f"Memory bank for this repository: `{bank}`. Name it as bank_id on every memory tool call."]
    failures = []
    try:
        query = f"Recent decisions, outcomes, failed approaches and open work for {bank}" + (f" on branch {branch}" if branch else "")
        recalled = await memory.recall_async(
            bank, query, budget=Budget.MID, max_tokens=RECALL_TOKENS, request_context=_ctx(),
            tag_groups=_TAG_GROUP_LIST_ADAPTER.validate_python(NO_TRANSCRIPTS),
        )
        facts = [f"- {fact.text}" + (f" (source: {fact.document_id})" if fact.document_id else "") for fact in recalled.results]
        if facts:
            parts.append("Recalled from earlier sessions:\n" + "\n".join(facts))
    except Exception as error:
        logger.exception("Cohortex session-start recall failed")
        failures.append(error)
    checkpoint = await latest_checkpoint(memory, bank, branch, session, failures)
    if checkpoint:
        parts.append("Latest checkpoint, word for word:\n" + checkpoint)
    if failures:
        details = "; ".join(str(error) for error in failures)
        parts.append(
            "Hindsight session-start retrieval failed, so this is not an empty result. "
            "Retry the relevant query with the Hindsight `recall` tool; if it also fails, report the retrieval failure. "
            f"Error: {details}"
        )
    return "<cohortex-memory>\n" + "\n\n".join(parts) + "\n</cohortex-memory>"


async def latest_checkpoint(memory, bank, branch, session, failures=None):
    since = datetime.now(timezone.utc) - timedelta(days=CHECKPOINT_DAYS)
    base = ["kind:checkpoint", f"repo:{bank}"] + ([f"branch:{branch}"] if branch else [])
    candidates = ([base + [f"session:{session}"]] if session else []) + [base]
    for tags in candidates:
        try:
            page = await memory.list_documents(
                bank, tags=tags, tags_match="all_strict", time_field="updated_at",
                start_date=since, limit=1, request_context=_ctx(),
            )
            items = page.get("items") or []
            if items:
                doc = await memory.get_document(items[0]["id"], bank, request_context=_ctx())
                if doc and doc.get("original_text"):
                    return doc["original_text"]
        except Exception as error:
            if failures is not None:
                logger.exception("Cohortex session-start checkpoint lookup failed")
                failures.append(error)
            continue
    return ""


async def save_transcript(memory, state, host, body):
    key = f"{host}:{_session_of(host, body)}"
    path = body.get("transcript_path") or body.get("transcriptPath")
    # Only Copilot and Claude Code transcripts are parsed; other hosts get session context and activity only.
    if host not in ("copilot", "claude") or not path or key.endswith(":"):
        return 0
    # The file read and git calls run off the event loop, which serves every session; the lock keeps
    # two hooks for one session from appending the same turns.
    async with state.lock(key):
        return await _save_new_turns(memory, state, host, body, key, path)


async def _save_new_turns(memory, state, host, body, key, path):
    saved = state.offset(key)
    turns, line = await asyncio.to_thread(_transcript_turns, host, path, saved["line"])
    if not turns:
        state.set_offset(key, {**saved, "line": line})
        return 0
    bank, branch = await asyncio.to_thread(resolve_bank, body.get("cwd"))
    session = _session_of(host, body)
    tags = ["kind:transcript", f"repo:{bank}", f"session:{session}", f"host:{host}"] + ([f"branch:{branch}"] if branch else [])
    text = "\n\n".join(f"[{t['time'] or ''}] {t['role']}: {t['text']}" for t in turns)
    segment, chars = saved["segment"], saved["chars"]
    if chars and chars + len(text) > TRANSCRIPT_SEGMENT_CHARS:
        segment, chars = segment + 1, 0
    item = {
        "content": text,
        "document_id": f"transcript:{key}" + (f":{segment}" if segment else ""),
        "update_mode": "append",
        "tags": tags,
        "context": f"{host} session transcript",
        "metadata": {"host": host, "session": session, "repository": bank, "branch": branch, "segment": str(segment)},
    }
    if turns[-1]["time"]:
        item["event_date"] = turns[-1]["time"]
    await memory.submit_async_retain(bank, [item], request_context=_ctx())
    state.set_offset(key, {"line": line, "segment": segment, "chars": chars + len(text)})
    return len(turns)


def host_reply(host, event, text):
    # Claude Code, Codex, Gemini CLI and Factory Droid all read hookSpecificOutput; Copilot CLI reads additionalContext.
    if host == "copilot":
        return {"additionalContext": text}
    return {"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}}


class CohortexHttpExtension(HttpExtension):
    def __init__(self, config):
        super().__init__(config)
        self.state = _State()
        self.memory = None
        self.timer = None
        self.tidy_op = None
        self.tidy_doc = None
        self.tidy_banks = set()
        self.tidy_skip = set()
        self.tidy_queue = []
        self.tidy_listed = -float(TIDY_SETTLE_SECONDS)

    async def on_startup(self):
        self.timer = asyncio.create_task(self._idle_loop())

    async def _drain_spool(self):
        """Sessions the launcher spooled while the server was down: keep each open while its host runs, then save it.

        Their later hooks may have found the server still starting, so the transcript is saved here when the host exits.
        """
        for file in sorted((HOME / "spool").glob("*.json")):
            try:
                record = json.loads(file.read_text(encoding="utf-8"))
                host, pid, body = record["host"], int(record.get("pid") or 0), dict(record["body"])
            except (OSError, ValueError, KeyError, TypeError):
                file.unlink(missing_ok=True)
                continue
            session = _session_of(host, body)
            if host == "copilot" and session and not (body.get("transcriptPath") or body.get("transcript_path")):
                root = Path(os.environ.get("COPILOT_HOME") or Path.home() / ".copilot")
                body["transcriptPath"] = str(root / "session-state" / session / "events.jsonl")
            key = f"{host}:{session}"
            alive = _process_alive(pid) if pid > 0 else time.time() - file.stat().st_mtime <= STALE_SESSION_SECONDS
            if alive:
                if key not in self.state.sessions:
                    self.state.touch(key, {"pid": pid})
                continue
            if self.memory is None:
                continue
            try:
                await save_transcript(self.memory, self.state, host, body)
            except Exception:
                continue
            file.unlink(missing_ok=True)

    async def _idle_loop(self):
        while True:
            try:
                await self._drain_spool()
            except Exception:
                pass
            await asyncio.sleep(30)
            now = time.monotonic()
            for key, entry in list(self.state.sessions.items()):
                if not _session_open(entry, now):
                    self.state.sessions.pop(key, None)
            if self.memory is not None:
                try:
                    await self._tidy_tick()
                except Exception:
                    logger.warning("Tidy pass failed", exc_info=True)
            if self._in_use(now) or self.memory is None:
                continue
            try:
                # A tidy pass in flight counts as a pending save, so the server stops only after it ends.
                if await pending_saves(self.memory):
                    continue
            except Exception:
                continue
            # A session, request or save may have arrived while pending_saves ran.
            if self._in_use(time.monotonic()):
                continue
            await stop_server(self.memory)

    def _in_use(self, now):
        return bool(self.state.sessions) or ACTIVITY.busy(now) or now - ACTIVITY.last < IDLE_SECONDS

    async def _tidy_tick(self):
        """Re-extract one settled document with the LLM while no save is waiting.

        Writes are stored as chunks so they are searchable at once. This pass re-runs one document through
        retain under the bank's ``tidy`` strategy, the same call Hindsight's reprocess makes but with that
        strategy, so facts are extracted in the background, one document at a time and only while no save is
        queued, whether or not sessions are open. The strategy is kept in the document's retain parameters,
        which marks it tidied; a later write replaces them, so the document is stored as chunks again and
        tidied again once it settles.
        """
        memory = self.memory
        if self.tidy_op:
            bank_id, document_id = self.tidy_doc
            status = await memory.get_operation_status(bank_id, self.tidy_op, request_context=_ctx())
            if status.get("status") in ("pending", "processing"):
                return
            if status.get("status") != "completed":
                self.tidy_skip.add((bank_id, document_id))
            self.tidy_op = self.tidy_doc = None
        if await pending_saves(memory):
            return
        if not self.tidy_queue:
            if time.monotonic() - self.tidy_listed < TIDY_SETTLE_SECONDS:
                return
            self.tidy_queue = await self._tidy_candidates()
            self.tidy_listed = time.monotonic()
        while self.tidy_queue:
            bank_id, document_id, updated_at = self.tidy_queue.pop(0)
            doc = await memory.get_document(document_id, bank_id, request_context=_ctx())
            # Skip it if it was tidied or written since it was listed; a newer write is picked up next listing.
            if not doc or not doc.get("original_text") or doc.get("updated_at") != updated_at:
                continue
            retain_params = doc.get("retain_params") or {}
            if retain_params.get("strategy") == TIDY_STRATEGY:
                continue
            await self._ensure_tidy_strategy(bank_id)
            item = {**retain_params, "strategy": TIDY_STRATEGY}
            stored_date = item.get("event_date")
            if isinstance(stored_date, str) and is_placeholder_date(datetime.fromisoformat(stored_date)):
                item["event_date"] = None
            item.update(content=doc["original_text"], document_id=document_id, update_mode="replace",
                        force_reextract=True)
            if doc.get("attachment_filenames"):
                item["attachment_filenames"] = {**(item.get("attachment_filenames") or {}), **doc["attachment_filenames"]}
            if doc.get("tags"):
                item["tags"] = doc["tags"]
            result = await memory.submit_async_retain(bank_id, [item], strategy=TIDY_STRATEGY, request_context=_ctx())
            if result and result.get("operation_id"):
                self.tidy_op, self.tidy_doc = str(result["operation_id"]), (bank_id, document_id)
            else:
                self.tidy_skip.add((bank_id, document_id))
            return

    async def _tidy_candidates(self):
        """Settled, untidied documents other than transcripts, curated kinds and checkpoints first, then oldest."""
        memory = self.memory
        settled = datetime.now(timezone.utc) - timedelta(seconds=TIDY_SETTLE_SECONDS)
        no_transcripts = _TAG_GROUP_LIST_ADAPTER.validate_python(NO_TRANSCRIPTS)
        banks = await memory.list_banks(limit=1000, request_context=_ctx())
        found = []
        for bank in banks.get("banks", []):
            bank_id = bank.get("bank_id") or bank.get("id")
            cursor = None
            while True:
                page = await memory.list_documents(
                    bank_id, tag_groups=no_transcripts, time_field="updated_at", end_date=settled,
                    limit=500, cursor=cursor, request_context=_ctx(),
                )
                for doc in page.get("items") or []:
                    tags = set(doc.get("tags") or [])
                    if ((doc.get("retain_params") or {}).get("strategy") == TIDY_STRATEGY
                            or not doc.get("text_length") or (bank_id, doc["id"]) in self.tidy_skip):
                        continue
                    rank = (not tags & set(TIDY_FIRST), "kind:checkpoint" not in tags, doc["updated_at"])
                    found.append((rank, (bank_id, doc["id"], doc["updated_at"])))
                cursor = page.get("next_cursor")
                if not cursor:
                    break
        return [entry for _, entry in sorted(found, key=lambda pair: pair[0])]

    async def _ensure_tidy_strategy(self, bank_id):
        if bank_id in self.tidy_banks:
            return
        config = await self.memory.get_bank_config(bank_id, request_context=_ctx())
        strategies = dict(config.overrides.get("retain_strategies") or {})
        if strategies.get(TIDY_STRATEGY) != TIDY_CONFIG:
            strategies[TIDY_STRATEGY] = TIDY_CONFIG
            await self.memory.update_bank_config(bank_id, {"retain_strategies": strategies}, request_context=_ctx())
        self.tidy_banks.add(bank_id)

    def get_router(self, memory):
        self.memory = memory
        state = self.state
        router = APIRouter()
        # Every hook route counts as activity and stays running until it answers; /health does not.
        hooks = APIRouter(dependencies=[Depends(_tracked)])

        # A browser page can post a simple form to loopback but cannot send a JSON content type without a CORS
        # preflight, so every POST route requires one. Every hook sends application/json.
        def json_only(request):
            if not request.headers.get("content-type", "").lower().startswith("application/json"):
                raise HTTPException(status_code=415, detail="application/json required")

        async def body_of(request):
            json_only(request)
            try:
                body = await request.json()
            except Exception:
                return {}
            return body if isinstance(body, dict) else {}

        @router.get("/health")
        async def health():
            return {"ok": True, "sessions": len(state.sessions)}

        @hooks.post("/session-start")
        async def session_start(request: Request, host: str = "copilot", pid: int = 0, readside: bool = True):
            body = await body_of(request)
            session = _session_of(host, body)
            bank, branch = await asyncio.to_thread(resolve_bank, body.get("cwd"))
            state.touch(f"{host}:{session}", {"bank": bank, "pid": pid if _process_alive(pid) else 0})
            text = await session_context(memory, bank, branch, session, readside)
            return host_reply(host, "SessionStart", text)

        @hooks.post("/heartbeat")
        async def heartbeat(request: Request, host: str = "copilot", pid: int = 0):
            body = await body_of(request)
            session = _session_of(host, body)
            if not session:
                state.touch()
                return {}
            key = f"{host}:{session}"
            # A prompt after a restart reopens a session the server no longer knows, with its host process.
            known = key in state.sessions
            state.touch(key, {} if known or not _process_alive(pid) else {"pid": pid})
            return {}

        @hooks.post("/stop")
        async def stop(request: Request, host: str = "copilot"):
            body = await body_of(request)
            if body.get("agentId"):
                return {}
            state.touch(f"{host}:{_session_of(host, body)}")
            await save_transcript(memory, state, host, body)
            return {}

        @hooks.post("/end")
        async def end(request: Request, host: str = "copilot"):
            body = await body_of(request)
            key = f"{host}:{_session_of(host, body)}"
            try:
                await save_transcript(memory, state, host, body)
            finally:
                state.drop(key)
            return {}

        @router.post("/shutdown")
        async def shutdown(request: Request):
            json_only(request)
            asyncio.get_running_loop().call_later(0.2, lambda: asyncio.ensure_future(stop_server(memory)))
            return {"stopping": True}

        router.include_router(hooks)
        return router


def _agent(ctx):
    request_context = getattr(ctx, "request_context", None)
    return request_context is not None and not getattr(request_context, "internal", False)


class CohortexValidator(OperationValidatorExtension):
    """Counts agent calls on the REST API as activity and refuses deleting or clearing a bank.

    Recall and reflect hand the same request context to their check and completion hooks, so those two stay
    marked running until they finish. The server's own internal calls (tidy pass, session start) are not agent
    activity and are skipped.
    """

    async def validate_retain(self, ctx):
        if _agent(ctx):
            ACTIVITY.touch()
        return ValidationResult.accept()

    async def validate_recall(self, ctx):
        if _agent(ctx):
            ACTIVITY.begin(id(ctx.request_context))
        return ValidationResult.accept()

    async def validate_reflect(self, ctx):
        if _agent(ctx):
            ACTIVITY.begin(id(ctx.request_context))
        return ValidationResult.accept()

    async def on_recall_complete(self, result):
        if _agent(result):
            ACTIVITY.end(id(result.request_context))

    async def on_reflect_complete(self, result):
        if _agent(result):
            ACTIVITY.end(id(result.request_context))

    async def validate_bank_read(self, ctx):
        if _agent(ctx):
            ACTIVITY.touch()
        return ValidationResult.accept()

    async def validate_bank_write(self, ctx):
        if not _agent(ctx):
            return ValidationResult.accept()
        ACTIVITY.touch()
        # MCP delete_bank and clear_memories, and REST DELETE /banks/{id} and /memories, all arrive here.
        if ctx.operation == BankWriteOperation.DELETE_BANK:
            return ValidationResult.reject(
                "Deleting or clearing a memory bank is disabled. Use delete_document to replace a document "
                "or invalidate_memory to retire one fact.", status_code=403)
        return ValidationResult.accept()

    async def filter_mcp_tools(self, bank_id, request_context, tools):
        return tools - REFUSED_TOOLS


class _McpActivity(Middleware):
    """Every MCP message counts as activity, and a request stays marked running until it answers."""

    async def on_message(self, context, call_next):
        key = ACTIVITY.begin()
        try:
            return await call_next(context)
        finally:
            ACTIVITY.end(key)


RECALL_DESCRIPTION = """Search stored memories and return the matching facts, grouped by the document each came from.

Each document group gives its document id once, usable with get_document, and its retain
context once; each fact gives only its text, its date and its fact type. Groups and facts
are in rank order. Session transcripts are left out unless tags or tag_groups name
kind:transcript."""

REFLECT_DESCRIPTION = """Reason across stored memories and return a synthesized answer.

Use recall for "what did we record about X?" and reflect for "what should we do about X,
given everything recorded?". Reflect is slower and costs model calls. Session transcripts
are left out unless tags or tag_groups name kind:transcript."""


def _tag_groups(tags, tag_groups):
    """The caller's tag_groups, with transcripts excluded unless the caller's filter names them.

    The engine AND-s tags and tag_groups, so a tags-only filter keeps the exclusion too."""
    groups = list(tag_groups or [])
    if TRANSCRIPT_TAG not in (tags or []) and TRANSCRIPT_TAG not in json.dumps(groups):
        groups += NO_TRANSCRIPTS
    return _TAG_GROUP_LIST_ADAPTER.validate_python(groups)


def _fact_date(fact):
    return fact.mentioned_at or fact.occurred_start


def _project(facts):
    """The agent-facing recall payload: facts grouped by source document, in rank order."""
    groups = {}
    for fact in facts:
        group = groups.get(fact.document_id)
        if group is None:
            group = groups[fact.document_id] = {"document": fact.document_id, "context": fact.context, "facts": []}
        item = {"text": fact.text, "date": _fact_date(fact), "type": fact.fact_type}
        if fact.context != group["context"]:
            item["context"] = fact.context
        group["facts"].append(item)
    return json.dumps({"documents": list(groups.values())}, separators=(",", ":"))


def _tools_config(memory, multi_bank):
    config = MCPToolsConfig(
        bank_id_resolver=get_current_bank_id,
        api_key_resolver=get_current_api_key,
        tenant_id_resolver=get_current_tenant_id,
        api_key_id_resolver=get_current_api_key_id,
        mcp_authenticated_resolver=get_current_mcp_authenticated,
        extra_headers_resolver=get_current_extra_headers,
        include_bank_id_param=multi_bank,
    )

    # The same bank checks upstream register_mcp_tools wires into its own tools.
    async def resolve_alias(bank_id):
        return await memory.resolve_bank_alias(bank_id, request_context=_get_request_context(config))

    async def refuse_knowledge_bank(bank_id):
        await memory.refuse_knowledge_bank(bank_id, request_context=_get_request_context(config))

    config.bank_alias_resolver = resolve_alias
    config.knowledge_bank_refuser = refuse_knowledge_bank
    return config


BUDGETS = {"low": Budget.LOW, "mid": Budget.MID, "high": Budget.HIGH}


def _register_recall(mcp, memory, multi_bank):
    config = _tools_config(memory, multi_bank)
    budgets = BUDGETS

    async def run(query, max_tokens, budget, types, prefer_observations, tags, tags_match, tag_groups,
                  query_timestamp, bank_id):
        try:
            bank = await _resolve_bank(config, bank_id)
            if bank is None:
                return "Error: No bank_id configured"
            if tags is not None and tag_groups is not None:
                raise ValueError("'tags' and 'tag_groups' are mutually exclusive. Use 'tag_groups' for compound filtering.")
            context = _get_request_context(config)
            if max_tokens is None:
                settings = await memory.get_bank_config(bank, request_context=context)
                max_tokens = settings.config["recall_max_tokens"]
            kwargs = {
                "bank_id": bank,
                "query": query,
                "fact_type": types if types is not None else list(VALID_RECALL_FACT_TYPES),
                "prefer_observations": prefer_observations,
                "budget": budgets.get(budget.lower(), Budget.HIGH),
                "max_tokens": max_tokens,
                "request_context": context,
            }
            if tags is not None:
                kwargs["tags"] = tags
                kwargs["tags_match"] = tags_match
            kwargs["tag_groups"] = _tag_groups(tags, tag_groups)
            if query_timestamp is not None:
                kwargs["question_date"] = parse_timestamp(query_timestamp)
            recalled = await memory.recall_async(**kwargs)
            return _project(recalled.results)
        except Exception as e:
            logger.exception("Cohortex recall failed")
            return _error_json(e, documents=[])

    # The two signatures mirror upstream: the multi-bank endpoint takes bank_id, a single-bank one does not.
    if multi_bank:

        @mcp.tool(name="recall", description=RECALL_DESCRIPTION, annotations=_tool_annotations("recall"), output_schema=None)
        async def recall(
            query: str,
            max_tokens: int | None = None,
            budget: str = "high",
            types: list[str] | None = None,
            prefer_observations: bool | None = None,
            tags: list[str] | None = None,
            tags_match: TagsMatch = "any",
            tag_groups: list[dict] | None = None,
            query_timestamp: str | None = None,
            bank_id: str | None = None,
        ) -> str:
            """
            Args:
                query: Natural language search query.
                max_tokens: Token budget for the recalled fact text.
                    Default: the bank's recall_max_tokens setting.
                budget: Search effort, 'low', 'mid' or 'high' (default 'high').
                types: Fact types to include ('world', 'experience', 'observation'). Default: all.
                prefer_observations: Drop raw facts that a returned observation was built from.
                    Default: the bank's recall_prefer_observations setting.
                tags: Tags to filter by. Mutually exclusive with tag_groups. Session transcripts
                    (tag kind:transcript) are left out unless tags or tag_groups name that tag;
                    pass tags=["kind:transcript"] to search them.
                tags_match: 'any', 'all', 'any_strict', 'all_strict' or 'exact' (default 'any').
                tag_groups: Compound tag filter, for example
                    [{"not": {"tags": ["closeout"], "match": "any_strict"}}].
                query_timestamp: ISO time anchoring relative dates in the query.
                bank_id: Bank to search. Default: the session bank.
            """
            return await run(query, max_tokens, budget, types, prefer_observations, tags, tags_match, tag_groups,
                             query_timestamp, bank_id)

    else:

        @mcp.tool(name="recall", description=RECALL_DESCRIPTION, annotations=_tool_annotations("recall"), output_schema=None)
        async def recall(
            query: str,
            max_tokens: int | None = None,
            budget: str = "high",
            types: list[str] | None = None,
            prefer_observations: bool | None = None,
            tags: list[str] | None = None,
            tags_match: TagsMatch = "any",
            tag_groups: list[dict] | None = None,
            query_timestamp: str | None = None,
        ) -> str:
            """
            Args:
                query: Natural language search query.
                max_tokens: Token budget for the recalled fact text.
                    Default: the bank's recall_max_tokens setting.
                budget: Search effort, 'low', 'mid' or 'high' (default 'high').
                types: Fact types to include ('world', 'experience', 'observation'). Default: all.
                prefer_observations: Drop raw facts that a returned observation was built from.
                    Default: the bank's recall_prefer_observations setting.
                tags: Tags to filter by. Mutually exclusive with tag_groups. Session transcripts
                    (tag kind:transcript) are left out unless tags or tag_groups name that tag;
                    pass tags=["kind:transcript"] to search them.
                tags_match: 'any', 'all', 'any_strict', 'all_strict' or 'exact' (default 'any').
                tag_groups: Compound tag filter, for example
                    [{"not": {"tags": ["closeout"], "match": "any_strict"}}].
                query_timestamp: ISO time anchoring relative dates in the query.
            """
            return await run(query, max_tokens, budget, types, prefer_observations, tags, tags_match, tag_groups,
                             query_timestamp, None)


def _register_reflect(mcp, memory, multi_bank):
    """Upstream reflect, plus tag_groups and the transcript exclusion recall applies."""
    config = _tools_config(memory, multi_bank)

    async def run(query, context, budget, max_tokens, response_schema, tags, tags_match, tag_groups,
                  apply_all_directives, include_based_on, include_trace, bank_id):
        try:
            bank = await _resolve_bank(config, bank_id)
            if bank is None:
                return "Error: No bank_id configured"
            if tags is not None and tag_groups is not None:
                raise ValueError("'tags' and 'tag_groups' are mutually exclusive. Use 'tag_groups' for compound filtering.")
            kwargs = {
                "bank_id": bank,
                "query": query,
                "budget": BUDGETS.get(budget.lower(), Budget.LOW),
                "context": context,
                "max_tokens": max_tokens,
                "apply_all_directives": apply_all_directives,
                "request_context": _get_request_context(config),
                "tag_groups": _tag_groups(tags, tag_groups),
            }
            if response_schema is not None:
                kwargs["response_schema"] = response_schema
            if tags is not None:
                kwargs["tags"] = tags
                kwargs["tags_match"] = tags_match
            result = await memory.reflect_async(**kwargs)
            data = json.loads(result.model_dump_json())
            if not include_based_on:
                data.pop("based_on", None)
            if not include_trace:
                for key in ("tool_trace", "llm_trace", "directives_applied"):
                    data.pop(key, None)
            if response_schema is not None and hasattr(result, "structured_output"):
                data["structured_output"] = result.structured_output
            return json.dumps(data, indent=2)
        except OperationValidationError as e:
            return json.dumps({"error": str(e)})
        except Exception as e:
            logger.exception("Cohortex reflect failed")
            return _error_json(e, text="")

    if multi_bank:

        @mcp.tool(name="reflect", description=REFLECT_DESCRIPTION, annotations=_tool_annotations("reflect"), output_schema=None)
        async def reflect(
            query: str,
            context: str | None = None,
            budget: str = "low",
            max_tokens: int = 4096,
            response_schema: dict | None = None,
            tags: list[str] | None = None,
            tags_match: TagsMatch = "any",
            tag_groups: list[dict] | None = None,
            apply_all_directives: bool = False,
            include_based_on: bool = False,
            include_trace: bool = False,
            bank_id: str | None = None,
        ) -> str:
            """
            Args:
                query: The question or topic to reflect on.
                context: Why this reflection is needed.
                budget: Search effort, 'low', 'mid' or 'high' (default 'low').
                max_tokens: Maximum tokens for the answer (default 4096).
                response_schema: JSON schema for a structured_output field in the response.
                tags: Tags to filter memories by. Mutually exclusive with tag_groups. Session
                    transcripts (tag kind:transcript) are left out unless tags or tag_groups name
                    that tag.
                tags_match: 'any', 'all', 'any_strict', 'all_strict' or 'exact' (default 'any').
                tag_groups: Compound tag filter, for example
                    [{"not": {"tags": ["closeout"], "match": "any_strict"}}].
                apply_all_directives: Apply every active directive regardless of tags.
                include_based_on: Include the source facts the answer used.
                include_trace: Include the internal trace (large; for debugging).
                bank_id: Bank to reflect in. Default: the session bank.
            """
            return await run(query, context, budget, max_tokens, response_schema, tags, tags_match, tag_groups,
                             apply_all_directives, include_based_on, include_trace, bank_id)

    else:

        @mcp.tool(name="reflect", description=REFLECT_DESCRIPTION, annotations=_tool_annotations("reflect"), output_schema=None)
        async def reflect(
            query: str,
            context: str | None = None,
            budget: str = "low",
            max_tokens: int = 4096,
            response_schema: dict | None = None,
            tags: list[str] | None = None,
            tags_match: TagsMatch = "any",
            tag_groups: list[dict] | None = None,
            apply_all_directives: bool = False,
            include_based_on: bool = False,
            include_trace: bool = False,
        ) -> str:
            """
            Args:
                query: The question or topic to reflect on.
                context: Why this reflection is needed.
                budget: Search effort, 'low', 'mid' or 'high' (default 'low').
                max_tokens: Maximum tokens for the answer (default 4096).
                response_schema: JSON schema for a structured_output field in the response.
                tags: Tags to filter memories by. Mutually exclusive with tag_groups. Session
                    transcripts (tag kind:transcript) are left out unless tags or tag_groups name
                    that tag.
                tags_match: 'any', 'all', 'any_strict', 'all_strict' or 'exact' (default 'any').
                tag_groups: Compound tag filter, for example
                    [{"not": {"tags": ["closeout"], "match": "any_strict"}}].
                apply_all_directives: Apply every active directive regardless of tags.
                include_based_on: Include the source facts the answer used.
                include_trace: Include the internal trace (large; for debugging).
            """
            return await run(query, context, budget, max_tokens, response_schema, tags, tags_match, tag_groups,
                             apply_all_directives, include_based_on, include_trace, None)


class CohortexMcpExtension(MCPExtension):
    def register_tools(self, mcp, memory):
        mcp.add_middleware(_McpActivity())
        # Upstream recall and reflect stay the engine API over REST; on MCP, where agents read them,
        # Cohortex's replace them. Only an endpoint that offered a tool gets one, with the same bank parameter.
        tools = _get_mcp_tools(mcp)
        for name, register in (("recall", _register_recall), ("reflect", _register_reflect)):
            upstream = tools.get(name)
            if upstream is not None:
                multi_bank = "bank_id" in (upstream.parameters or {}).get("properties", {})
                mcp.local_provider.remove_tool(name)
                register(mcp, memory, multi_bank)

        @mcp.tool(output_schema=None)
        async def latest_checkpoint_document(bank_id: str, branch: str = "", session: str = "") -> str:
            """Return the latest checkpoint from the last 14 days, word for word.

            Matches documents tagged kind:checkpoint and repo:<bank_id>, plus
            branch:<branch> when given. A checkpoint from the given session wins
            over a newer one from another session. Returns an empty string when
            none matches, or a structured error when retrieval fails.
            """
            failures = []
            checkpoint = await latest_checkpoint(memory, bank_id, branch, session, failures)
            if failures:
                return _error_json(failures[0], documents=[])
            return checkpoint
