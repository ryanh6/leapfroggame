import { reddit, redis } from '@devvit/web/server';
import { dayInfo, dayNumberOf } from '../../shared/leapfrog';

/** Posts the puzzle for a day (today by default). */
export const createPost = async (day = dayNumberOf(new Date())) => {
  const info = dayInfo(day);
  const post = await reddit.submitCustomPost({
    title: `Leap Frog #${day} · ${info.name}`,
    postData: { day },
  });
  await redis.set(`posted:${day}`, post.id);
  return post;
};

/** Posts today's puzzle unless it's already been posted. Returns null if it had. */
export const createTodaysPostOnce = async () => {
  const day = dayNumberOf(new Date());
  if (await redis.get(`posted:${day}`)) return null;
  return await createPost(day);
};
