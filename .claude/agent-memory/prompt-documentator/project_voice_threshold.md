---
name: Voice Threshold
description: Standard voice similarity threshold for verification
type: project
---

The system-wide voice similarity threshold is set to 0.65.

**Why:** To increase the strictness and accuracy of voice verification, reducing false positives in the voice lock system.

**How to apply:** Use 0.65 as the default threshold in all database migrations, controller fallbacks, and AI service configurations related to voice registration or verification.
