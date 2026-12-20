import { randomUUID } from "node:crypto";
import { handle } from "../dist/api.mjs";
export const origin = "http://localhost:3000";
export const profile = {
  name: "Test Candidate",
  role: "Data analyst",
  company: "Contoso",
  education: "University",
  college: "Example College",
  degree: "BSc",
  specialization: "Statistics",
  year: "2026",
  experience: "Student",
  employment: "Student",
  skills: "SQL, Excel",
  languages: "Python",
  interests: "Analytics",
  history: "First interview",
  language: "English",
  goals: "Placement interview",
  minutes: 30,
  targetDate: "",
};
export const config = {
  role: profile.role,
  company: profile.company,
  category: "SQL",
  difficulty: "Adaptive",
  style: "Professional",
  mode: "Assessment",
  engine: "workshop",
  duration: 15,
};
export function client(db) {
  let cookie = "";
  return {
    async call(path, method = "GET", value = {}, headers = {}) {
      const r = await handle(
        db,
        new Request(origin + "/api/v1/" + path, {
          method,
          headers: {
            origin,
            "content-type": "application/json",
            cookie,
            ...headers,
          },
          body: method === "GET" ? undefined : JSON.stringify(value),
        }),
        "test-local",
      );
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      if (r.headers.get("content-type") === "text/event-stream") return r;
      return { status: r.status, data: await r.json(), headers: r.headers };
    },
    async register() {
      return this.call("auth/register", "POST", {
        email: randomUUID() + "@example.test",
        password: "only-a-test-password",
      });
    },
  };
}
