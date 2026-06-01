'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/Button';
import { Input, Select, Textarea } from '@/components/Input';

const LEVEL_OPTIONS = [
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
];

interface CreateCourseResponse {
  id: string;
  slug: string;
}

export function NewCourseForm() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState('BEGINNER');
  const [language, setLanguage] = useState('English');
  const [priceUsd, setPriceUsd] = useState('0');
  const [isFree, setIsFree] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const priceCents = isFree
        ? 0
        : Math.max(0, Math.round(Number(priceUsd) * 100));
      const res = await fetch('/api/proxy/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          level,
          language,
          priceCents,
          isFree,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      const out = (await res.json()) as CreateCourseResponse;
      router.push(`/instructor/courses/${out.id}/edit`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <Input
        name="title"
        label="Title"
        required
        minLength={3}
        maxLength={120}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="e.g. Build a Production-Grade LMS"
      />
      <Textarea
        name="description"
        label="Description"
        required
        minLength={10}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Who is this for? What will they learn?"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Select
          name="level"
          label="Level"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          options={LEVEL_OPTIONS}
        />
        <Input
          name="language"
          label="Language"
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
        />
      </div>

      <fieldset className="flex flex-col gap-3 rounded-md border border-border-subtle bg-bg-subtle p-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isFree}
            onChange={(e) => setIsFree(e.target.checked)}
            className="h-4 w-4 rounded border-border bg-bg-base accent-accent"
          />
          Free course
        </label>
        {!isFree && (
          <Input
            name="price"
            label="Price (USD)"
            type="number"
            min={0}
            step="0.01"
            value={priceUsd}
            onChange={(e) => setPriceUsd(e.target.value)}
          />
        )}
      </fieldset>

      {error && (
        <p className="rounded-md border border-danger-border bg-danger-bg px-3 py-2 text-sm text-danger-text">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? 'Creating…' : 'Create draft'}
        </Button>
      </div>
    </form>
  );
}
