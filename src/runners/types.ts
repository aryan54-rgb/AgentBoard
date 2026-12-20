export interface RunnerInput {
  prompt: string;
  cwd: string;
}

export interface Runner {
  run(input: RunnerInput): Promise<string>;
}
