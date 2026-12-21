import { isAllowedVideoUrl, lessonSchema } from '../src/content/content.types';

const base = { id: 'v-1', title: 'T', track: 'html', order: 1, minutes: 5,
  realLife: { whatItIs: 'A thing that does stuff.', whatItDoes: 'It does something useful for people.', whereUsed: ['Schools', 'Shops'], youCouldBuild: 'A small site.' } };
const step = (url: string, transcript = 'This is the full written version of the video for offline reading.') =>
  ({ type: 'video', title: 'Watch', url, transcript, why: 'It shows how real websites are put together.' });

describe('video lessons', () => {
  it.each(['https://www.youtube.com/watch?v=abc123', 'https://youtu.be/abc123', 'https://vimeo.com/123456', 'https://cdn.example.org/lesson.mp4'])('allows %s', (u) => {
    expect(isAllowedVideoUrl(u)).toBe(true);
    expect(lessonSchema.safeParse({ ...base, steps: [step(u)] }).success).toBe(true);
  });
  it.each(['http://youtu.be/abc', 'https://evil.example.com/watch', 'javascript:alert(1)', 'https://user:pw@youtu.be/x', 'not a url'])('refuses %s', (u) => {
    expect(isAllowedVideoUrl(u)).toBe(false);
    expect(lessonSchema.safeParse({ ...base, steps: [step(u)] }).success).toBe(false);
  });
  it('needs a transcript', () => {
    expect(lessonSchema.safeParse({ ...base, steps: [step('https://youtu.be/abc', 'short')] }).success).toBe(false);
  });
});
