import React, { useMemo, useState } from 'react';
import { AtSign } from 'lucide-react';
import type { PublicUser } from '../types';

interface TagMentionInputProps {
  value: string;
  onChange: (next: string) => void;
  users: PublicUser[];
  placeholder?: string;
  rows?: number;
  maxLength?: number;
}

export const TagMentionInput: React.FC<TagMentionInputProps> = ({
  value,
  onChange,
  users,
  placeholder = 'Write a comment... Type @ to search and tag users by unique name',
  rows = 2,
  maxLength = 1500,
}) => {
  const [cursorPos, setCursorPos] = useState<number>(value.length);
  const [showDropdown, setShowDropdown] = useState<boolean>(false);

  const activeQuery = useMemo(() => {
    const before = value.slice(0, cursorPos);
    const match = before.match(/(?:^|\s)@([a-z0-9_]*)$/i);
    return match ? match[1].toLowerCase() : null;
  }, [value, cursorPos]);

  const suggestions = useMemo(() => {
    if (activeQuery === null) return [];
    return users
      .filter((u) => u.uniqueName.toLowerCase().includes(activeQuery))
      .slice(0, 6);
  }, [activeQuery, users]);

  const insertTag = (uniqueName: string) => {
    const before = value.slice(0, cursorPos);
    const after = value.slice(cursorPos);
    const replacedBefore = before.replace(/@([a-z0-9_]*)$/i, `@${uniqueName} `);
    const next = `${replacedBefore}${after}`.slice(0, maxLength);
    onChange(next);
    setShowDropdown(false);
  };

  return (
    <div className="relative">
      <textarea
        value={value}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          setCursorPos(e.target.selectionStart || e.target.value.length);
          setShowDropdown(true);
        }}
        onClick={(e) => setCursorPos((e.target as HTMLTextAreaElement).selectionStart || value.length)}
        onKeyUp={(e) => setCursorPos((e.target as HTMLTextAreaElement).selectionStart || value.length)}
        className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#141518] text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-[#D4AF37]"
      />

      {showDropdown && activeQuery !== null && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 bottom-full mb-1.5 z-30 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#1E2025] shadow-lg overflow-hidden">
          <div className="px-3 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5">
            <AtSign className="w-3 h-3 text-[#B48612] dark:text-[#E2BE53]" />
            Tag user by unique name
          </div>
          {suggestions.map((u) => (
            <button
              key={u.uid}
              type="button"
              onClick={() => insertTag(u.uniqueName)}
              className="w-full px-3 py-2 text-left flex items-center justify-between hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                @{u.uniqueName}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate max-w-[160px]">
                {u.displayName}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
