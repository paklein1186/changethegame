import { describe, expect, it, vi } from "vitest";
import { LOGIN_TIMEOUT, loginErrorKey, loginValues, withLoginTimeout } from "@/lib/loginForm";

function form(email: string, password: string) {
  const f = document.createElement("form");
  f.innerHTML = `<input name="email" /><input name="password" type="password" />`;
  (f.elements.namedItem("email") as HTMLInputElement).value = email;
  (f.elements.namedItem("password") as HTMLInputElement).value = password;
  return f;
}

describe("connexion", () => {
  it("lit les champs remplis automatiquement même quand l'état React est vide", () => {
    expect(loginValues(form(" a@b.co ", "secret"), { email: "", password: "" })).toEqual({ email: "a@b.co", password: "secret" });
  });

  it("garde l'état React quand le formulaire est vide", () => {
    expect(loginValues(form("", ""), { email: "x@y.z", password: "p" })).toEqual({ email: "x@y.z", password: "p" });
  });

  it("traduit les erreurs connues", () => {
    expect(loginErrorKey("Invalid login credentials")).toBe("auth.loginErrors.invalid");
    expect(loginErrorKey("Email not confirmed")).toBe("auth.loginErrors.notConfirmed");
    expect(loginErrorKey("Failed to fetch")).toBe("auth.loginErrors.network");
    expect(loginErrorKey(LOGIN_TIMEOUT)).toBe("auth.loginErrors.timeout");
    expect(loginErrorKey("autre chose")).toBeNull();
  });

  it("abandonne une connexion qui ne répond pas", async () => {
    vi.useFakeTimers();
    const pending = withLoginTimeout(new Promise(() => {}), 1000);
    const check = expect(pending).rejects.toThrow(LOGIN_TIMEOUT);
    vi.advanceTimersByTime(1001);
    await check;
    vi.useRealTimers();
  });
});
