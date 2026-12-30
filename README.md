<div align="center">

# Sequence

**Five in a row with cards, on a 3D table in your browser.**<br>
Play friends with a room code, or play bots. Up to 3 teams of 2.

### [Play now → sequence.khachdikhach.com](https://sequence.khachdikhach.com)

No account. No download. Works on phones.

<img src="docs/home.webp" alt="The first screen: the board on a walnut table, with Play bots, New room and Join room" width="100%">

</div>

## When a team wins

<img src="docs/win.webp" alt="The last token makes a row of five, the row jumps, and chinar leaves fall over the screen" width="100%">

## What you get

| | |
|---|---|
| **Rooms** | One tap opens a room. Share the 4-letter code or the link. |
| **Host controls** | Set teams, players, rows to win, hand size, turn timer and board. Move or kick players, and lock the room. |
| **Bots** | Easy, Normal and Hard. They fill empty seats, and take over when a player leaves. |
| **Review** | The server keeps your games. After a game, or later from My games, step through every move. The board shows missed rows, missed blocks and wasted jacks, and the card that was better. |
| **Two modes** | **Normal** draws cards for you. **Manual** feels like the real table: you draw from the bank yourself, and a card played too early is lost. |
| **Chat** | In the room and in the game. |
| **Drop out, come back** | A reload keeps your seat and your cards. If the host leaves, another player becomes host. |

<img src="docs/room.webp" alt="A room with three teams, the rules and the chat" width="100%">

<img src="docs/game.webp" alt="A game with six seats. The chosen card lights its two places on the board" width="100%">

## On a phone

<div align="center">
<img src="docs/phones.webp" alt="The first screen, a room and a game on a phone" width="92%">
</div>

## How to play

1. Play a card from your hand, and put a token on one of its two places on the board.
2. Draw a new card.
3. Make a row of five in any direction. The four corners are free for everyone.

| Card | What it does |
|---|---|
| **Two-eyed jack** ♣ ♦ | Wild. Put a token on any open place. |
| **One-eyed jack** ♠ ♥ | Take away one token of another team. A finished row is safe. |
| **Used cards** | Every used card, jacks too, goes to the Dispense. An empty Bank is filled with the shuffled Dispense. |
| **Full board** | After the board is full, 10 rounds with no new row end the game. The team with the most rows wins. |
| **Dead card** | Both of its places are covered. On your turn, swap as many of them as you want. |

When the bank is empty, the used cards are shuffled into a new one.

## How it works

```mermaid
flowchart LR
  A[Player] <-->|WebSocket| R
  B[Player] <-->|WebSocket| R
  subgraph Cloudflare
    W[Worker] --> R[One Durable Object per room]
  end
  R --> G[Rules and bots]
```

- **The room is the referee.** The server holds the deck and every hand. Each player only receives their own cards.
- **Fast by design.** The page is plain TypeScript with no framework. The table is drawn by a small WebGL2 engine written for this game, with shadows, in about 500 lines.
- **Your move shows at once.** The browser runs the same rules as the server, so you never wait for the network.
- **Fair shuffle.** Cards are shuffled with secure random numbers from `crypto.getRandomValues`.

| Path | What is there |
|---|---|
| `src/rules.ts` | All game rules, with no screen or network code |
| `src/bot.ts` | The bots |
| `src/review.ts` | Finds the moves that could be better |
| `worker/games.ts` | The store of played games |
| `src/scene.ts`, `src/shape.ts` | The 3D table |
| `src/art.ts` | Cards, board and chinar leaf |
| `src/main.ts` | Screens and controls |
| `worker/room.ts` | Rooms, turns, chat and the timer |

## Run it yourself

You need [Node](https://nodejs.org) and [Wrangler](https://developers.cloudflare.com/workers/wrangler/).

```sh
npm install
npm run build
npm run dev     # http://localhost:8790
npm test        # rules, bots and full games
```

To put it on your own Cloudflare account, change `account_id` and `routes` in `wrangler.jsonc`, then run `npm run deploy`.

## Credits

The king, queen and jack pictures come from the public domain deck by [Byron Knoll](https://github.com/notpeter/Vector-Playing-Cards). Fonts: [Lilita One](https://fonts.google.com/specimen/Lilita+One) and [Rubik](https://fonts.google.com/specimen/Rubik).

## License

[MIT](LICENSE)
