"use client";
import { useActionState } from "react";
import { joinByCode } from "@/app/actions/lms";

export default function JoinForm() {
  const [state, action, pending] = useActionState(joinByCode, undefined);
  return (
    <form action={action} className="card row" style={{ marginBottom: 18, alignItems: "end" }}>
      <div className="sp">
        <label htmlFor="code" style={{ marginTop: 0 }}>Join code from your teacher</label>
        <input id="code" name="code" required placeholder="e.g. 4F9A2C" />
      </div>
      <button className="btn p" disabled={pending}>Join</button>
      {state?.error && <p className="err" style={{ width: "100%", margin: 0 }}>{state.error}</p>}
    </form>
  );
}
