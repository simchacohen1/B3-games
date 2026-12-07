# Live Screens (work in progress)

Draft. The teacher sees every boy's current sols.tools page live by page mirroring (rrweb), not video.
No clicks or share prompts for the boys, nothing outside sols.tools, nothing stored.

Plan:
- Boys' pages already hold a PeerJS "presence" connection to the teacher's lesson. Mirroring rides on that same connection.
- Boys send nothing until the teacher opens the Live Screens grid. Small tiles: a few updates a second. The boy the teacher clicks: fully smooth.
- Passwords, passcodes and private fields are masked on the boy's computer before anything is sent.
- Boys see a small note "Your teacher can see your sols.tools screen" while it is on.
- No database rules change. Nothing is stored.

Status: being built. See the PR for progress and test results.
