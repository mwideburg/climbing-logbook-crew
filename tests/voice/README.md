# Voice logging tests

These aren't part of `tests/run.py`, because they need Node and two packages:

```
npm install --no-save @electric-sql/pglite deno
node tests/voice/database.mjs     the rules in add-voice-logging.sql
node tests/voice/stress.mjs       random and nonsense climbs, in two databases that must agree
node tests/voice/connector.mjs    the connector, with signed requests
```

They use a private, empty database in memory and never reach yours.
