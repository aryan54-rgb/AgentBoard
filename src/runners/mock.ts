import type { Runner } from "./types.js";

export const mockRunner: Runner = {
  async run({ prompt }) {
    return prompt;
  },
};
