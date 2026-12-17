import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  AgeRating,
  RoomCategoryValue,
  RoomCountryValue,
} from '../types/talkstage';
import { COUNTRY_VALUES } from '../data/mockData';

interface CreateRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    topic: string;
    category: RoomCategoryValue;
    country: RoomCountryValue;
    rating: AgeRating;
  }) => void;
}

const ROOM_CATEGORIES: RoomCategoryValue[] = [
  'Music & Singing',
  'Culture & History',
  'Tech & AI',
  'General Chat',
];

const RATINGS: Array<{ value: AgeRating; label: string }> = [
  { value: 'G', label: 'G — General' },
  { value: 'R', label: 'R — Restricted' },
  { value: 'A', label: 'A — Adult' },
];

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({
  isOpen,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [category, setCategory] = useState<RoomCategoryValue>('General Chat');
  const [country, setCountry] = useState<RoomCountryValue>('Global');
  const [rating, setRating] = useState<AgeRating>('G');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onCreate({
      title: title.trim(),
      topic: topic.trim() || 'Open voice & cam stage · Be respectful on the mic',
      category,
      country,
      rating,
    });
    setTitle('');
    setTopic('');
    setCategory('General Chat');
    setCountry('Global');
    setRating('G');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-room-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#131823] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2
            id="create-room-heading"
            className="font-display text-base font-bold text-slate-900 dark:text-slate-50"
          >
            Open a New TalkStage Room
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label
              htmlFor="room-title-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Room Title
            </label>
            <input
              id="room-title-input"
              type="text"
              required
              maxLength={64}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Late Night Jazz & Guitar Jam"
              className="w-full h-9 px-3 text-sm rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div>
            <label
              htmlFor="room-topic-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Room Topic / Welcome Banner
            </label>
            <input
              id="room-topic-input"
              type="text"
              maxLength={100}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Short description shown in the directory"
              className="w-full h-9 px-3 text-sm rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="room-country-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Country / Region
              </label>
              <select
                id="room-country-select"
                value={country}
                onChange={(e) => setCountry(e.target.value as RoomCountryValue)}
                className="w-full h-9 px-2.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {COUNTRY_VALUES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="room-category-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Category
              </label>
              <select
                id="room-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as RoomCategoryValue)}
                className="w-full h-9 px-2.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              >
                {ROOM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="room-rating-select"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Age Rating
            </label>
            <select
              id="room-rating-select"
              value={rating}
              onChange={(e) => setRating(e.target.value as AgeRating)}
              className="w-full h-9 px-2.5 text-xs rounded-lg bg-slate-50 dark:bg-[#0D111A] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              {RATINGS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              Create & Join Stage
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
