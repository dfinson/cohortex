import { fail } from "./run.js";

export const experienceAgent = "interactive-presentation";

// The dashboard is an add-on to Foreman. `present` says whether an earlier install left it on this machine.
// install: --dashboard with Foreman. keep: Foreman without an option and an existing copy, which is updated in place.
// remove: --no-dashboard, or Foreman not selected, with an existing copy. none: nothing to do.
export function dashboardAction(options, present) {
  if (options.agents.includes("foreman") && options.dashboard === true) return "install";
  if (options.agents.includes("foreman") && options.dashboard === undefined && present) return "keep";
  return present ? "remove" : "none";
}

// CodeBurn feeds the dashboard's Spend view, so it is installed only with a dashboard that stays. Removal leaves it in place.
export const includesCodeburn = (options) => ["install", "keep"].includes(options.dashboardAction);

export const usage = `Usage: npx cohortex [options]

Install agents, supporting tools, skills and Hindsight memory.

Options:
  --agents NAME,NAME   Select agents (default: all)
  --dashboard         Install Foreman's dashboard and CodeBurn (needs foreman)
  --no-dashboard      Remove Foreman's dashboard (needs foreman)
  --list              List available agents
  --yes, -y           Approve the printed plan
  --dry-run           Print the plan and exit before downloads or writes
  --help, -h          Show help
  --version, -v       Show version

Memory:
  --memory-port PORT   Local Hindsight port (default: 8888)
  --no-hindsight-reading
                       Disable automatic shared Hindsight reading`;

export function parseArgs(argv, allAgents) {
  const options = {
    agents: allAgents, yes: false, dryRun: false, memoryPort: 8888,
    list: false, help: false, version: false,
    systemPackages: true, skills: true, readside: true, memory: true,
    playwright: true, hyperframes: true, demo: true, dashboard: undefined,
  };
  const dashboardFlags = [];
  let selections = 0;
  const args = [...argv];
  const value = (flag) => {
    const next = args.shift();
    if (!next || next.startsWith("-")) fail(`${flag} requires a value.`);
    return next;
  };
  while (args.length) {
    const arg = args.shift();
    switch (arg) {
      case "--agents": options.agents = value(arg).split(","); selections++; break;
      case "--yes": case "-y": options.yes = true; break;
      case "--dry-run": options.dryRun = true; break;
      case "--dashboard": options.dashboard = true; dashboardFlags.push(arg); break;
      case "--no-dashboard": options.dashboard = false; dashboardFlags.push(arg); break;
      case "--memory-port": {
        const port = value(arg);
        if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) fail("Invalid memory port.");
        options.memoryPort = +port;
        break;
      }
      case "--no-hindsight-reading": options.readside = false; break;
      case "--list": options.list = true; break;
      case "--help": case "-h": options.help = true; break;
      case "--version": case "-v": options.version = true; break;
      default:
        if (["install", "publish", "memory", "tools"].includes(arg)) {
          fail(`The ${arg} command was removed.\nRun npx cohortex to install Cohortex. Add --dry-run to inspect the plan.`);
        }
        fail(`Unsupported argument: ${arg}.\nRun npx cohortex to install Cohortex. Use --help for the available options.`);
    }
  }
  if (selections > 1) fail("Pass --agents once, with comma-separated agent names.");
  const unknown = options.agents.filter((name) => !allAgents.includes(name));
  if (!options.agents.length || unknown.length) fail(`Unknown agent: ${unknown.join(", ") || "(empty)"}. Use --list.`);
  if (new Set(dashboardFlags).size > 1) fail("Pass either --dashboard or --no-dashboard, not both.");
  if (dashboardFlags.length && !options.agents.includes("foreman")) {
    fail(`${dashboardFlags[0]} applies only with Foreman. Add foreman to --agents, or omit ${dashboardFlags[0]}.`);
  }
  options.experience = options.agents.includes(experienceAgent);
  return options;
}
