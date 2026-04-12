---
name: Bottom Navigation Removal
description: Decision to remove BottomNavigationBar from the main scaffold
type: feedback
---

The `BottomNavigationBar` was removed from the `ScaffoldWithBottomNav` in the Flutter application.

**Why:** It was causing an 18px bottom overflow issue on the chat voice screen and obstructed the "immersive" feel of the Onyx Protocol (Neural Wave) design.

**How to apply:** Avoid re-introducing a persistent bottom navigation bar. Use full-screen scaffolds for voice-centric screens to maintain layout integrity and design consistency.
