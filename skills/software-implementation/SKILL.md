---
name: software-implementation
description: Implement an authorized software change with proportionate investigation, design judgment, and verification.
---

# Software Implementation

Establish the approved outcome and constraints. Inspect affected callers,
existing patterns, contracts and failure paths before changing code. Preserve
unrelated work and behavior.

Prefer the smallest complete change. Reuse existing capabilities. Separate
responsibilities, preserve substitutability, keep interfaces focused and
dependencies directed toward stable boundaries where that reduces coupling.
Do not add abstractions solely to satisfy a principle.

Handle relevant errors explicitly. Run the smallest authorized checks that
exercise the changed behavior and inspect their results. Report the actual
change, evidence and any unmet or unverified requirement. Do not add tests or
scripts when the repository or user prohibits them.

Em dashes are banned from all output.
