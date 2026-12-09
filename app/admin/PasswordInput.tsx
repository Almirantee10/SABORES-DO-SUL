"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Password field with an eye button that shows what was typed, to check it before sending. */
export function PasswordInput({ value, onChange, autoComplete, required, maxLength }: { value: string; onChange: (v: string) => void; autoComplete: string; required?: boolean; maxLength?: number }) {
  const [show, setShow] = useState(false);
  return (
    <span className="pw-wrap">
      <input type={show ? "text" : "password"} autoComplete={autoComplete} value={value} maxLength={maxLength} required={required} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="pw-eye" aria-label={show ? "Esconder a senha" : "Mostrar a senha"} aria-pressed={show} onClick={() => setShow((s) => !s)}>
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </span>
  );
}
