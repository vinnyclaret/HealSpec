export type Story = { id: "US-101"; title: string; acceptance: string[] };
export type Evidence = { runId: string; reportPath: string; time: string };
export type Defect = { id: string; storyId: "US-101"; rules: string[]; evidence: Evidence[] };

export interface AlmAdapter {
  getStory(id: Story["id"]): Promise<Story>;
  recordFailure(storyId: Story["id"], rules: string[], evidence: Evidence): Promise<Defect>;
}
