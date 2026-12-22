/** Every guide answers all of these, or says that the answer was not found. */
export const QUESTION_TEXT = {
  create_app: "Where and how do you create the OAuth app?",
  who_can_create: "Which account, plan, role or organization do you need to create it?",
  redirects_and_secrets: "What are the rules for redirect addresses, client secrets and app names?",
  scopes: "Which permissions exist, and which ones need extra approval?",
  private_use: "What can you do without any review, for example for your own team or test users?",
  public_access: "What must happen before any customer can connect?",
  review_requirements: "What do you have to submit for review?",
  review_time: "How long does review take?",
  cost: "What does it cost, including any outside security assessment?",
  token_lifetime: "How long do tokens last, and how are they renewed?",
  rejection: "What gets an app rejected, and what happens then?",
} as const;

export type Question = keyof typeof QUESTION_TEXT;
export const QUESTIONS = Object.keys(QUESTION_TEXT) as Question[];
export const AUDIENCES = ["my_team", "few_customers", "anyone"] as const;
export type Audience = (typeof AUDIENCES)[number];
