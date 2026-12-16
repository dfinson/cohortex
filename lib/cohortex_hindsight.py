"""Cohortex extensions for a self-hosted Hindsight server.

Loaded by the server through HINDSIGHT_API_HTTP_EXTENSION,
HINDSIGHT_API_MCP_EXTENSION and HINDSIGHT_API_OPERATION_VALIDATOR_EXTENSION.
The HTTP routes serve the session hooks and the bridge, the validator keeps
superseded documents out of recall, and an idle timer stops the server when no
session is open and no save is pending.
"""

import asyncio
import hashlib
import json
import os
import re
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from hindsight_api.engine.response_models import Budget
from hindsight_api.engine.search.tags import TagGroupLeaf, TagGroupNot
from hindsight_api.extensions import HttpExtension, MCPExtension, OperationValidatorExtension, ValidationResult
from hindsight_api.models import RequestContext

HOME = Path(__file__).resolve().parent
IDLE_SECONDS = int(os.environ.get("COHORTEX_MEMORY_IDLE_SECONDS", "600"))
STALE_SESSION_SECONDS = 2 * 60 * 60
CHECKPOINT_DAYS = 14
RECALL_TOKENS = 1500
GLOBAL_BANK = "global"
INJECTED = re.compile(r"<cohortex-memory>.*?</cohortex-memory>", re.S)
NOT_SUPERSEDED = TagGroupNot(filter=TagGroupLeaf(tags=["superseded"], match="any_strict"))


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
    if host == "claude":
        return body.get("session_id") or ""
    return body.get("sessionId") or ""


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


class _State:
    def __init__(self):
        self.sessions = {}
        self.last_activity = time.monotonic()
        self.offsets_dir = HOME / "state"
        self.offsets_dir.mkdir(exist_ok=True)

    def touch(self, key=None, info=None):
        self.last_activity = time.monotonic()
        if key:
            entry = self.sessions.setdefault(key, {})
            entry.update(info or {})
            entry["seen"] = self.last_activity

    def drop(self, key):
        self.sessions.pop(key, None)
        self.last_activity = time.monotonic()

    def _offset_file(self, key):
        return self.offsets_dir / (hashlib.sha256(key.encode()).hexdigest()[:32] + ".json")

    def offset(self, key):
        try:
            return int(json.loads(self._offset_file(key).read_text()).get("line", 0))
        except (OSError, ValueError):
            return 0

    def set_offset(self, key, line):
        self._offset_file(key).write_text(json.dumps({"line": line}))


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


async def session_context(memory, bank, branch, session):
    parts = [f"Memory bank for this repository: `{bank}`. Name it as bank_id on every memory tool call."]
    try:
        query = f"Recent decisions, outcomes, failed approaches and open work for {bank}" + (f" on branch {branch}" if branch else "")
        recalled = await memory.recall_async(
            bank, query, budget=Budget.MID, max_tokens=RECALL_TOKENS,
            tag_groups=[NOT_SUPERSEDED], request_context=_ctx(),
        )
        facts = [f"- {fact.text}" + (f" (source: {fact.document_id})" if fact.document_id else "") for fact in recalled.results]
        if facts:
            parts.append("Recalled from earlier sessions:\n" + "\n".join(facts))
    except Exception:
        pass
    checkpoint = await latest_checkpoint(memory, bank, branch, session)
    if checkpoint:
        parts.append("Latest checkpoint, word for word:\n" + checkpoint)
    return "<cohortex-memory>\n" + "\n\n".join(parts) + "\n</cohortex-memory>"


async def latest_checkpoint(memory, bank, branch, session):
    since = datetime.now(timezone.utc) - timedelta(days=CHECKPOINT_DAYS)
    base = ["kind:checkpoint", f"repo:{bank}"] + ([f"branch:{branch}"] if branch else [])
    candidates = ([base + [f"session:{session}"]] if session else []) + [base]
    for tags in candidates:
        try:
            page = await memory.list_documents(
                bank, tags=tags, tags_match="all_strict", tag_groups=[NOT_SUPERSEDED], time_field="updated_at",
                start_date=since, limit=1, request_context=_ctx(),
            )
            items = page.get("items") or []
            if items:
                doc = await memory.get_document(items[0]["id"], bank, request_context=_ctx())
                if doc and doc.get("original_text"):
                    return doc["original_text"]
        except Exception:
            continue
    return ""


async def save_transcript(memory, state, host, body):
    key = f"{host}:{_session_of(host, body)}"
    path = body.get("transcript_path") or body.get("transcriptPath")
    if not path or key.endswith(":"):
        return 0
    start = state.offset(key)
    turns, line = _transcript_turns(host, path, start)
    if not turns:
        state.set_offset(key, line)
        return 0
    bank, branch = resolve_bank(body.get("cwd"))
    session = _session_of(host, body)
    tags = ["kind:transcript", f"repo:{bank}", f"session:{session}", f"host:{host}"] + ([f"branch:{branch}"] if branch else [])
    text = "\n\n".join(f"[{t['time'] or ''}] {t['role']}: {t['text']}" for t in turns)
    item = {
        "content": text,
        "document_id": f"transcript:{key}",
        "update_mode": "append",
        "tags": tags,
        "context": f"{host} session transcript",
        "metadata": {"host": host, "session": session, "repository": bank, "branch": branch},
    }
    if turns[-1]["time"]:
        item["event_date"] = turns[-1]["time"]
    await memory.submit_async_retain(bank, [item], request_context=_ctx())
    state.set_offset(key, line)
    return len(turns)


def host_reply(host, event, text):
    if host == "claude":
        return {"hookSpecificOutput": {"hookEventName": event, "additionalContext": text}}
    return {"additionalContext": text}


async def supersede(memory, bank_id, document_id):
    return await memory.update_document(document_id, bank_id, add_tags=["superseded"], request_context=_ctx())


class CohortexHttpExtension(HttpExtension):
    def __init__(self, config):
        super().__init__(config)
        self.state = _State()
        self.memory = None
        self.timer = None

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
            if self.state.sessions or now - self.state.last_activity < IDLE_SECONDS or self.memory is None:
                continue
            try:
                if await pending_saves(self.memory):
                    continue
            except Exception:
                continue
            # A session or save may have arrived while pending_saves ran.
            if self.state.sessions or time.monotonic() - self.state.last_activity < IDLE_SECONDS:
                continue
            await stop_server(self.memory)

    def get_router(self, memory):
        self.memory = memory
        state = self.state
        router = APIRouter()

        # A browser page can post a simple form to loopback but cannot send a JSON content type without a CORS
        # preflight, so every POST route requires one. All hooks and the bridge send application/json.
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

        @router.post("/session-start")
        async def session_start(request: Request, host: str = "copilot", pid: int = 0):
            body = await body_of(request)
            session = _session_of(host, body)
            bank, branch = resolve_bank(body.get("cwd"))
            state.touch(f"{host}:{session}", {"bank": bank, "pid": pid if _process_alive(pid) else 0})
            text = await session_context(memory, bank, branch, session)
            return host_reply(host, "SessionStart", text)

        @router.post("/heartbeat")
        async def heartbeat(request: Request, host: str = "bridge"):
            body = await body_of(request)
            state.touch(f"{host}:{_session_of(host, body) or body.get('session', '')}")
            return {}

        @router.post("/stop")
        async def stop(request: Request, host: str = "copilot"):
            body = await body_of(request)
            if body.get("agentId"):
                return {}
            state.touch(f"{host}:{_session_of(host, body)}")
            await save_transcript(memory, state, host, body)
            return {}

        @router.post("/end")
        async def end(request: Request, host: str = "copilot"):
            body = await body_of(request)
            key = f"{host}:{_session_of(host, body) or body.get('session', '')}"
            try:
                await save_transcript(memory, state, host, body)
            finally:
                state.drop(key)
            return {}

        @router.post("/supersede")
        async def supersede_route(request: Request):
            body = await body_of(request)
            state.touch()
            return {"superseded": await supersede(memory, body["bank_id"], body["document_id"])}

        @router.post("/shutdown")
        async def shutdown(request: Request):
            json_only(request)
            asyncio.get_running_loop().call_later(0.2, lambda: asyncio.ensure_future(stop_server(memory)))
            return {"stopping": True}

        return router


class CohortexValidator(OperationValidatorExtension):
    """Leaves superseded documents out of every recall that does not ask for them."""

    async def validate_retain(self, ctx):
        return ValidationResult.accept()

    async def validate_recall(self, ctx):
        if "superseded" in repr(ctx.tags) + repr(ctx.tag_groups):
            return ValidationResult.accept()
        return ValidationResult.accept_with(tag_groups=[*(ctx.tag_groups or []), NOT_SUPERSEDED])

    async def validate_reflect(self, ctx):
        return ValidationResult.accept()


class CohortexMcpExtension(MCPExtension):
    def register_tools(self, mcp, memory):
        @mcp.tool(output_schema=None)
        async def supersede_document(bank_id: str, document_id: str) -> str:
            """Mark a stored document as superseded by a newer correction.

            Recall leaves superseded documents out unless a query asks for them.
            Store the correcting document first, then call this with the earlier
            document's id.
            """
            done = await supersede(memory, bank_id, document_id)
            return f"superseded {document_id}" if done else f"no document {document_id} in {bank_id}"

        @mcp.tool(output_schema=None)
        async def latest_checkpoint_document(bank_id: str, branch: str = "", session: str = "") -> str:
            """Return the latest checkpoint from the last 14 days, word for word.

            Matches documents tagged kind:checkpoint and repo:<bank_id>, plus
            branch:<branch> when given. A checkpoint from the given session wins
            over a newer one from another session. Returns an empty string when
            none matches.
            """
            return await latest_checkpoint(memory, bank_id, branch, session)
