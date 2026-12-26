import { describe, expect, it } from "vitest";
import { loginFor, signupFor } from "@/lib/signupFor";

describe("signupFor", () => {
  it("garde la page d'origine, encodée", () => {
    expect(signupFor("/courses/1?x=1&y=2")).toBe("/signup?redirect=%2Fcourses%2F1%3Fx%3D1%26y%3D2");
    expect(loginFor("/events/9")).toBe("/login?redirect=%2Fevents%2F9");
  });
});
