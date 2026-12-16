"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, SlidersHorizontal } from "lucide-react";

interface PromptInputProps {
  onSubmit: (prompt: string, depth: string, maxSources: number, pages?: number, layout?: string, font?: string, visualMode?: string) => void;
  isRunning: boolean;
  examples?: string[];
}

const MIN_LENGTH = 10;

const DEPTHS = [
  { value: "quick", label: "Quick", hint: "fewer sources, faster" },
  { value: "standard", label: "Standard", hint: "the usual" },
  { value: "deep", label: "Deep", hint: "more sources, slower" },
];

export function PromptInput({ onSubmit, isRunning, examples = [] }: PromptInputProps) {
  const [prompt, setPrompt] = useState("");
  const [depth, setDepth] = useState("standard");
  const [maxSources, setMaxSources] = useState(20);
  const [showOptions, setShowOptions] = useState(false);
  const [touched, setTouched] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const ids = { input: useId(), hint: useId(), options: useId() };

  const trimmed = prompt.trim();
  const tooShort = trimmed.length < MIN_LENGTH;
  const canSubmit = !tooShort && !isRunning;

  const submit = () => {
    setTouched(true);
    if (!canSubmit) {
      textareaRef.current?.focus();
      return;
    }
    onSubmit(trimmed, depth, maxSources, 12, "2 Column", "Times New Roman", "Auto Generate");
  };

  const applyExample = (text: string) => {
    setPrompt(text);
    setTouched(false);
    textareaRef.current?.focus();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="w-full"
    >
      <label htmlFor={ids.input} className="eyebrow block mb-2">
        Topic
      </label>

      <div className="sheet rounded-[6px] transition-[border-color,box-shadow] focus-within:border-[var(--color-accent)] focus-within:shadow-[0_0_0_3px_rgba(31,58,95,0.12)]">
        <textarea
          ref={textareaRef}
          id={ids.input}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
          rows={3}
          maxLength={600}
          placeholder="e.g. The economics of high-speed rail in India compared with China and Japan"
          disabled={isRunning}
          aria-describedby={ids.hint}
          aria-invalid={touched && tooShort}
          className="block w-full resize-none bg-transparent px-4 pt-4 pb-2 font-serif text-[19px] leading-[1.45] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)]/80 placeholder:italic outline-none focus-visible:outline-none disabled:opacity-60"
        />

        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--color-border)] px-3 py-2.5">
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            aria-expanded={showOptions}
            aria-controls={ids.options}
            className="btn btn-quiet"
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            {depth === "standard" && maxSources === 20 ? "Settings" : `${DEPTHS.find((d) => d.value === depth)?.label}, ${maxSources} sources`}
          </button>

          <span id={ids.hint} className={`text-[13px] ${touched && tooShort ? "text-[var(--color-error)]" : "hidden sm:inline text-[var(--color-text-muted)]"}`}>
            {touched && tooShort
              ? `A few more words, please (at least ${MIN_LENGTH} characters).`
              : "Enter to start · Shift+Enter for a new line"}
          </span>

          <button type="submit" disabled={isRunning} className="btn btn-primary ml-auto">
            {isRunning ? (
              <>
                <span className="h-3.5 w-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" aria-hidden />
                Starting…
              </>
            ) : (
              <>
                Write the paper
                <ArrowRight className="h-4 w-4" aria-hidden />
              </>
            )}
          </button>
        </div>

        {showOptions && (
          <div id={ids.options} className="grid gap-4 border-t border-[var(--color-border)] px-4 py-4 sm:grid-cols-[1fr_auto]">
            <fieldset>
              <legend className="text-[13px] font-medium text-[var(--color-text-secondary)] mb-2">Depth</legend>
              <div className="inline-flex rounded-[4px] border border-[var(--color-border)] p-[3px] bg-[var(--color-bg-primary)]">
                {DEPTHS.map((d) => (
                  <label
                    key={d.value}
                    className={`cursor-pointer rounded-[3px] px-3 py-1.5 text-[14px] transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--color-accent)] ${
                      depth === d.value
                        ? "bg-[var(--color-bg-card)] text-[var(--color-text-primary)] shadow-[0_1px_2px_rgba(27,26,23,0.12)]"
                        : "text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                    }`}
                    title={d.hint}
                  >
                    <input
                      type="radio"
                      name="depth"
                      value={d.value}
                      checked={depth === d.value}
                      onChange={() => setDepth(d.value)}
                      className="sr-only"
                    />
                    {d.label}
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor={`${ids.options}-sources`} className="block text-[13px] font-medium text-[var(--color-text-secondary)] mb-2">
                Sources to look at
              </label>
              <input
                id={`${ids.options}-sources`}
                type="number"
                inputMode="numeric"
                value={maxSources}
                onChange={(e) => setMaxSources(Math.min(100, Math.max(5, Number(e.target.value) || 5)))}
                min={5}
                max={100}
                className="h-9 w-24 rounded-[4px] border border-[var(--color-border)] bg-[var(--color-bg-card)] px-3 font-mono text-[14px] text-[var(--color-text-primary)] outline-none focus:border-[var(--color-accent)]"
              />
            </div>
          </div>
        )}
      </div>

      {examples.length > 0 && (
        <div className="mt-5">
          <p className="text-[14px] text-[var(--color-text-muted)]">Or start from one of these:</p>
          <ul className="mt-1.5 space-y-1">
            {examples.map((ex) => (
              <li key={ex}>
                <button type="button" onClick={() => applyExample(ex)} className="text-link text-left text-[15px]">
                  {ex}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
