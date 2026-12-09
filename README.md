# Leap Frog

A daily frog-stacking puzzle for Reddit, built with Devvit Web.

One swipe moves every frog at once, but each frog moves its own way. Get them all onto the same tile in as few moves as you can. There's a new pond every day in three sizes (Easy, Medium and Hard), and everyone on the subreddit plays the same three puzzles.

## How to play

Swipe the pond, or use the arrow keys, to move. Every frog reacts to the same swipe:

- **Hop (green)** moves one tile the way you swipe.
- **Flip (red)** moves one tile the **opposite** way.
- **Leap (blue)** jumps exactly **two** tiles the way you swipe. It can jump over frogs and water.

The goal is to land every frog on the same tile.

What's on the pond:

- **The edge of the pond** is a wall. A frog that can't move stays put while the others go.
- **Rocks** block everyone, and Leap can't jump over them.
- **Water** stops Hop and Flip. Leap can jump over it, but can't land in it.
- **Lily pads** float on water and can be stood on, but they sink once the last frog hops off.
- Frogs can share a tile at any time and never block each other.

Bumping frogs into walls is the trick. While one frog is stuck, the others keep moving, so you can bring them together.

### Stars and par

Every puzzle shows its **par**, the fewest moves it can be solved in. Any solve counts as a win. Match par for three stars. **Hint** shows the best next move, and **Undo** and **Restart** are always there.

### Difficulty

| Level  | Frogs              | Board |
| ------ | ------------------ | ----- |
| Easy   | Hop and Flip       | 5×5   |
| Medium | Hop, Flip and Leap | 6×6   |
| Hard   | Hop, Flip and Leap | 7×7   |

New players can open **How to play** on the title screen: four short lessons on a small practice pond.

## The daily loop

- A new set of three ponds appears every day at midnight UTC. A scheduled job posts it to the subreddit automatically.
- Every puzzle is generated, checked to have a solution, and graded for difficulty by a solver and a "casual player" bot.
- Your stars, best moves and **daily streak** are saved. The title screen shows which levels you've stacked today and when the next pond arrives.
- After a win you see how many players stacked today's pond and how many hit par. **Share** copies a spoiler-free result to paste in the comments.

## Built with

- [Devvit Web](https://developers.reddit.com/): Reddit's developer platform (interactive posts, scheduler, Redis)
- React 19, Tailwind CSS 4, Vite, TypeScript
- Hono on the server, with Redis for daily puzzles, results and streaks
- HTML5 canvas for the isometric board, and the Web Audio API for sounds

## Development

> Needs Node 22.

- `npm run dev`: develop live on Reddit in your test subreddit
- `npm run build`: build the client and server
- `npm run deploy`: upload a new version of the app
- `npm run launch`: publish the app for review
- `npm run type-check`: type-check, lint and format
