// Asks questions in the terminal. Passwords aren't shown while they are typed.
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

export function asker() {
  let hidden = false;
  const output = new Writable({
    write(chunk, encoding, done) { if (!hidden) process.stdout.write(chunk, encoding); done(); },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  return {
    ask: async (question) => (await prompt.question(question)).trim(),
    async askHidden(question) {
      process.stdout.write(question);
      hidden = true;
      const answer = await prompt.question('');
      hidden = false;
      process.stdout.write('\n');
      return answer;
    },
    close: () => prompt.close(),
  };
}
