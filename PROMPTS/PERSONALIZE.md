# Personalize Friends Party Arcade with AI (Copy & Paste)

Want your own friends, nicknames, couples, and inside jokes in the game without editing JSON by hand?
Copy the prompt below and paste it into **ChatGPT, Claude, Codex, or Cursor**.

---

```text
I'm setting up Friends Party Arcade (a TV + phone party game) for my real friend group.
Please interview me with 8 quick, fun questions — one or two at a time — to learn about my crew:
1. What should our arcade title and TV host name be?
2. Who are the 4 to 6 friends playing (names + nicknames)?
3. Who is dating who (or best-friend duos) for Couples Therapy?
4. What is each friend's funniest habit or personality trait?
5. What is our crew's favorite hangout spot or restaurant?
6. What is one legendary group fail or inside joke?
7. What are our classic snacks, drinks, or road-trip quirks?
8. What roast level do we want from 1 (wholesome) to 5 (spicy, still friendly)?

After I answer, generate a complete, valid JSON file matching friends.config.schema.json (schemaVersion: 1) so I can save it as friends.local.json (which is gitignored and stays private on my computer).
Keep all jokes friendly and fun, use unique lowercase slug IDs for every player, and make sure every couple references valid player IDs.
```
