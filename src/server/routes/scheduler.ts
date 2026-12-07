import { Hono } from 'hono';
import { createTodaysPostOnce } from '../core/post';

export const scheduler = new Hono();

// Runs every day at 00:00 UTC (see devvit.json) and posts that day's puzzle.
scheduler.post('/daily-post', async (c) => {
  try {
    const post = await createTodaysPostOnce();
    console.log(post ? `Posted today's puzzle: ${post.id}` : "Today's puzzle was already posted");
    return c.json({ status: 'success' }, 200);
  } catch (error) {
    console.error(`Error posting daily puzzle: ${error}`);
    return c.json({ status: 'error' }, 400);
  }
});
