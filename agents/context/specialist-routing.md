<!-- cohortex-specialist-routing-start -->
# Specialist routing

For a clear specialist match, use a specialist shown as available by the current host unless more-specific routing, a user-named agent, or an explicit request not to delegate takes precedence. Invoke it through the host's supported contextual handoff instead of asking the user to activate it manually or asking the active agent to impersonate it.

Before handing off, verify that the host can select that specialist. Pass the original task, the user's constraints, and relevant context already available to you, including relevant Hindsight facts when shared reading is enabled.

If no specialist matches, the specialist is unavailable, or the host has no supported contextual handoff, continue the work locally without claiming a handoff. Rulesync distributes this guidance; it cannot guarantee agent registration, invocation, or host compliance.
<!-- cohortex-specialist-routing-end -->
