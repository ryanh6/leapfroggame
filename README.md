# Leap Frog

A daily frog-stacking puzzle for Reddit, built with Devvit Web.

One swipe moves every frog at once, but each frog moves its own way. Get them all onto the same tile in as few moves as you can. Three difficulties (Easy, Medium and Hard), and everyone on the subreddit plays the same three puzzles.

## How to play

Swipe the board, or use WASD / arrow keys, to move. Every frog reacts to the same swipe:

- **Hop (Green)** moves one tile the way you swipe.
- **Flip (Red)** moves one tile the **opposite** way.
- **Leap (Blue)** jumps exactly **two** tiles the way you swipe. It can jump over frogs and water.

The goal is to land every frog on the same tile so that they stack.

What's on the Board:

- **Rocks** block everyone, and Leap can't jump over them.
- **Water** stops Hop and Flip. Leap can jump over it, but can't land in it.
- **Lilypads** float on water and can be stood on, but they sink after the frog hops off.
- Frogs can share a tile at any time and never block each other.

### Stars and Par

Every puzzle shows its **Par**, the fewest moves it can be solved in. Any solve counts as a win. Match par for three stars. **Hint** shows the best next move, and **Undo** and **Restart** are always there.

## The daily loop

- A new set of three boards appears every day at midnight UTC. A scheduled job posts it to the subreddit automatically.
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
