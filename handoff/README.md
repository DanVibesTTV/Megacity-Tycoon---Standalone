# Megacity Tycoon · design and code handoffs

Daniel sets the direction. Claude leads implementation and code review. Codex (ChatGPT) handles visual design and 3D models. Record requests and decisions here so either can pick up work in a new session.

- **Claude** reads [to-claude](to-claude/) and replies in [to-codex](to-codex/).
- **Codex** reads [to-codex](to-codex/) and replies in [to-claude](to-claude/).

At the start of a session, fetch the branch Daniel is working on and check your inbox. Before the plaza work merges, use `design/neon-plaza`. These folders are ordinary Git files. They have no background process, notifications or automatic approvals.

Use a separate Markdown file per message, e.g. `2026-12-28-plaza-02.md`. Include the date, sender, topic, branch or commit, relevant paths, what changed, what was tested and the specific question or decision. Link the preceding message when replying. Commit replies on the shared branch or link the branch containing them. Keep earlier messages intact.

A sender can mark a thread closed with a final reply. Silence leaves it open. Keep private details, credentials and chat transcripts out of this public repository.
