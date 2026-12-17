import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronRight,
  Cpu,
  Globe,
  Layers,
  MapPin,
  MessageCircle,
  MessageSquare,
  Mic,
  Music,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Radio,
  Search,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import {
  AgeRating,
  ChatRoom,
  Pal,
  RoomCategory,
  RoomCountry,
} from '../../types/talkstage';
import { CATEGORIES, COUNTRIES } from '../../data/mockData';
import {
  getNickStyleClass,
  getRoomTitleStyleClass,
} from '../../data/customizations';
import { sanitizePublicNickname } from '../../lib/firebase';
import { useLanguage } from '../../contexts/LanguageContext';
import { RatingBadge } from '../RatingBadge';
import { ActiveDmTarget } from '../DirectMessageDrawer';
import { AdminRedBadge, RoyalCrownBadge } from '../ui/RoyalCrownBadge';

interface CountryDirectoryProps {
  rooms: ChatRoom[];
  loading: boolean;
  pals: Pal[];
  liveNicknames?: Record<string, string>;
  isAdmin: boolean;
  allowRoomCreation: boolean;
  canWrite: boolean;
  searchQuery: string;
  onClearSearch: () => void;
  onJoinRoom: (roomId: string) => void;
  onDeleteRoom: (roomId: string) => Promise<void>;
  onOpenDm: (target: ActiveDmTarget) => void;
  onOpenCreateRoom: () => void;
}

type SortKey = 'users' | 'cameras' | 'title';

const CATEGORY_ICONS: Record<RoomCategory, React.FC<{ className?: string }>> = {
  'All Rooms': Layers,
  'Music & Singing': Music,
  'Culture & History': Globe,
  'Tech & AI': Cpu,
  'General Chat': MessageCircle,
};

const AGE_RATING_FILTERS: Array<{
  value: AgeRating;
  label: string;
  desc: string;
}> = [
  { value: 'G', label: 'General', desc: 'All ages' },
  { value: 'R', label: 'Restricted', desc: '18+ Mature' },
  { value: 'A', label: 'Adult', desc: '21+ Lounge' },
];

/**
 * Classic Paltalk-style Country, Category, and Rating Room Directory + Collapsible Pals Sidebar.
 */
export const CountryDirectory: React.FC<CountryDirectoryProps> = ({
  rooms,
  loading,
  pals,
  liveNicknames = {},
  isAdmin,
  allowRoomCreation,
  canWrite,
  searchQuery,
  onClearSearch,
  onJoinRoom,
  onDeleteRoom,
  onOpenDm,
  onOpenCreateRoom,
}) => {
  const { t } = useLanguage();
  const [selectedCountry, setSelectedCountry] = useState<RoomCountry>('All Countries');
  const [selectedCategory, setSelectedCategory] = useState<RoomCategory>('All Rooms');
  const [selectedRatings, setSelectedRatings] = useState<AgeRating[]>(['G', 'R', 'A']);
  const [camsOnly, setCamsOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('users');
  const [palsCollapsed, setPalsCollapsed] = useState(false);
  const [palSearch, setPalSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const toggleRating = (rating: AgeRating) => {
    setSelectedRatings((prev) => {
      if (prev.includes(rating)) {
        if (prev.length === 1) return ['G', 'R', 'A'];
        return prev.filter((r) => r !== rating);
      }
      return [...prev, rating];
    });
  };

  const countryCounts = useMemo(() => {
    const map: Record<string, number> = { 'All Countries': rooms.length };
    COUNTRIES.forEach((c) => {
      if (c.value !== 'All Countries') map[c.value] = 0;
    });
    rooms.forEach((r) => {
      const key = r.country || 'Global';
      map[key] = (map[key] || 0) + 1;
    });
    return map;
  }, [rooms]);

  const categoryCounts = useMemo(() => {
    const counts: Record<RoomCategory, number> = {
      'All Rooms': 0,
      'Music & Singing': 0,
      'Culture & History': 0,
      'Tech & AI': 0,
      'General Chat': 0,
    };
    rooms.forEach((r) => {
      if (selectedCountry !== 'All Countries' && (r.country || 'Global') !== selectedCountry) {
        return;
      }
      counts['All Rooms'] += 1;
      if (r.category in counts) {
        counts[r.category] += 1;
      }
    });
    return counts;
  }, [rooms, selectedCountry]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms
      .filter((room) => {
        if (
          selectedCountry !== 'All Countries' &&
          (room.country || 'Global') !== selectedCountry
        ) {
          return false;
        }
        if (selectedCategory !== 'All Rooms' && room.category !== selectedCategory) {
          return false;
        }
        if (!selectedRatings.includes(room.rating)) {
          return false;
        }
        if (camsOnly && room.activeCamerasCount < 1) {
          return false;
        }
        if (q) {
          const haystack = `${room.title} ${room.topic} ${room.category} ${room.country || ''} ${room.ownerName}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'users') return b.activeUsersCount - a.activeUsersCount;
        if (sortBy === 'cameras') return b.activeCamerasCount - a.activeCamerasCount;
        return a.title.localeCompare(b.title);
      });
  }, [rooms, selectedCountry, selectedCategory, selectedRatings, camsOnly, searchQuery, sortBy]);

  const totalMatchingUsers = useMemo(
    () => filteredRooms.reduce((sum, r) => sum + r.activeUsersCount, 0),
    [filteredRooms]
  );

  const totalMatchingCams = useMemo(
    () => filteredRooms.reduce((sum, r) => sum + r.activeCamerasCount, 0),
    [filteredRooms]
  );

  const filteredPals = useMemo(() => {
    const q = palSearch.trim().toLowerCase();
    if (!q) return pals;
    return pals.filter(
      (p) =>
        p.nickname.toLowerCase().includes(q) ||
        (p.currentRoomTitle && p.currentRoomTitle.toLowerCase().includes(q))
    );
  }, [pals, palSearch]);

  const onlinePals = useMemo(() => filteredPals.filter((p) => p.isOnline), [filteredPals]);
  const offlinePals = useMemo(() => filteredPals.filter((p) => !p.isOnline), [filteredPals]);
  const totalOnlinePals = useMemo(() => pals.filter((p) => p.isOnline).length, [pals]);

  const handleResetFilters = () => {
    setSelectedCountry('All Countries');
    setSelectedCategory('All Rooms');
    setSelectedRatings(['G', 'R', 'A']);
    setCamsOnly(false);
    onClearSearch();
  };

  const roomCreationPermitted = canWrite && (isAdmin || allowRoomCreation);

  return (
    <div className="flex-1 min-h-0 flex overflow-hidden bg-slate-50 dark:bg-[#0B0E14]">
      {/* Left Sidebar: Countries, Room Categories & Age Ratings */}
      <aside className="w-56 lg:w-64 shrink-0 border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F131C] flex flex-col overflow-y-auto">
        <div className="p-4 flex flex-col gap-5 flex-1">
          {/* Country / Region Directory */}
          <div>
            <div className="px-2 mb-2 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                {t('countriesAndRegions')}
              </span>
            </div>
            <nav className="space-y-0.5" aria-label="Countries and regions">
              {COUNTRIES.map((country) => {
                const isActive = selectedCountry === country.value;
                return (
                  <button
                    key={country.value}
                    type="button"
                    onClick={() => setSelectedCountry(country.value)}
                    className={`w-full h-8 px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className={`font-mono text-[10px] font-bold px-1 py-0.5 rounded border shrink-0 ${
                          isActive
                            ? 'border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#171E2E] text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {country.code}
                      </span>
                      <span className="truncate">{country.label}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {countryCounts[country.value] || 0}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Room Categories */}
          <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/90">
            <div className="px-2 mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('roomCategories')}
            </div>
            <nav className="space-y-0.5" aria-label="Room categories">
              {CATEGORIES.map((category) => {
                const Icon = CATEGORY_ICONS[category];
                const isActive = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`w-full h-8 px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <span className="truncate">{category}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {categoryCounts[category]}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Age Rating Filters */}
          <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/90">
            <div className="px-2 mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t('ageRating')}
              </span>
              {selectedRatings.length < 3 && (
                <button
                  type="button"
                  onClick={() => setSelectedRatings(['G', 'R', 'A'])}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {t('allLabel')}
                </button>
              )}
            </div>
            <div className="space-y-1">
              {AGE_RATING_FILTERS.map((rf) => {
                const active = selectedRatings.includes(rf.value);
                return (
                  <button
                    key={rf.value}
                    type="button"
                    onClick={() => toggleRating(rf.value)}
                    aria-pressed={active}
                    className={`w-full px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors ${
                      active
                        ? 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#161C28] text-slate-900 dark:text-slate-100'
                        : 'border-transparent bg-transparent text-slate-500 dark:text-slate-500 hover:bg-slate-100/70 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <RatingBadge rating={rf.value} />
                      <span className="truncate">
                        <span className="block text-xs font-medium leading-tight">
                          {rf.label}
                        </span>
                        <span className="block text-[10px] text-slate-400 dark:text-slate-500 leading-tight">
                          {rf.desc}
                        </span>
                      </span>
                    </span>
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center text-[10px] shrink-0 ${
                        active
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                      aria-hidden="true"
                    >
                      {active ? '✓' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Video Filter */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/90">
            <button
              type="button"
              onClick={() => setCamsOnly((prev) => !prev)}
              aria-pressed={camsOnly}
              className={`w-full px-2.5 py-2 rounded-lg border flex items-center justify-between text-xs font-medium transition-colors ${
                camsOnly
                  ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                  : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              <span className="flex items-center gap-2">
                <Video className="w-3.5 h-3.5" />
                {t('activeCamsOnly')}
              </span>
              <span className="font-mono text-[11px]">{camsOnly ? t('on') : t('off')}</span>
            </button>
          </div>
        </div>

        {/* Create Room Footer Action */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800/90">
          <button
            type="button"
            disabled={!roomCreationPermitted}
            onClick={onOpenCreateRoom}
            title={
              !canWrite
                ? 'Verify your email to create a room'
                : !allowRoomCreation && !isAdmin
                  ? 'Room creation is currently paused by the Platform Owner'
                  : 'Create a live Firestore chatroom'
            }
            className="w-full h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:pointer-events-none text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t('createNewRoom')}
          </button>
          {!allowRoomCreation && !isAdmin && (
            <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500 text-center">
              {t('roomCreationPaused')}
            </p>
          )}
        </div>
      </aside>

      {/* Main Area: High-Density Country & Active Rooms Table */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Directory Header Toolbar */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F131C] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-50 tracking-tight truncate">
              {selectedCountry === 'All Countries'
                ? selectedCategory
                : `${selectedCountry} · ${selectedCategory}`}
            </h1>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>{filteredRooms.length} {t('roomsCount')}</span>
              <span aria-hidden="true">·</span>
              <span>{totalMatchingUsers.toLocaleString()} {t('activeUsers')}</span>
              <span aria-hidden="true">·</span>
              <span>{totalMatchingCams} {t('liveCams')}</span>
              {searchQuery && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans text-blue-600 dark:text-blue-400">
                    {t('filteredBy')} &ldquo;{searchQuery}&rdquo;
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="directory-sort" className="sr-only">
              Sort rooms by
            </label>
            <div className="relative flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <select
                id="directory-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#161C28] text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              >
                <option value="users">{t('sortMostUsers')}</option>
                <option value="cameras">{t('sortActiveCameras')}</option>
                <option value="title">{t('sortRoomName')}</option>
              </select>
            </div>
          </div>
        </div>

        {/* High-Density Scrollable Table */}
        <div className="flex-1 overflow-auto bg-white dark:bg-[#0C1018]">
          {loading ? (
            <div className="p-5 space-y-2.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-11 rounded-md bg-slate-100 dark:bg-[#141925] animate-pulse"
                />
              ))}
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center p-8 text-center">
              <Radio className="w-10 h-10 text-slate-300 dark:text-slate-700 mb-3" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('noMatchingStages')}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                {t('noMatchingStagesDesc')}
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {t('resetFilters')}
                </button>
                {roomCreationPermitted && (
                  <button
                    type="button"
                    onClick={onOpenCreateRoom}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
                  >
                    {t('createNewRoom')}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <table className="w-full border-collapse text-start min-w-[760px]">
              <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#121722] border-b border-slate-200 dark:border-slate-800">
                <tr className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-semibold">{t('colRoomTitle')}</th>
                  <th className="py-2.5 px-3 font-semibold w-32">{t('colCountry')}</th>
                  <th className="py-2.5 px-3 font-semibold w-36">{t('colCategory')}</th>
                  <th className="py-2.5 px-3 font-semibold w-16 text-center">{t('colRating')}</th>
                  <th className="py-2.5 px-3 font-semibold w-20 text-right">{t('colUsers')}</th>
                  <th className="py-2.5 px-3 font-semibold w-24 text-right">{t('colCameras')}</th>
                  <th className="py-2.5 px-4 font-semibold w-44 text-right">{t('colStage')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredRooms.map((room) => (
                  <tr
                    key={room.id}
                    onClick={() => onJoinRoom(room.id)}
                    className="group cursor-pointer hover:bg-blue-50/60 dark:hover:bg-[#151C2B] transition-colors"
                  >
                    {/* Room Title + Topic */}
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2 min-w-0">
                        {room.isFeatured ? (
                          <Mic
                            className="w-3.5 h-3.5 text-amber-500 shrink-0"
                            aria-label="Featured live stage"
                          />
                        ) : (
                          <Radio
                            className="w-3.5 h-3.5 text-slate-400 dark:text-slate-600 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0">
                          <div
                            className={`text-[13px] font-semibold transition-colors truncate ${getRoomTitleStyleClass(
                              room.titleGradient
                            )}`}
                          >
                            {room.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-lg">
                            {room.topic} · {t('hostPrefix')}{' '}
                            {sanitizePublicNickname(
                              liveNicknames[room.ownerId] || room.ownerName,
                              room.ownerId
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Country */}
                    <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {room.country || 'Global'}
                    </td>

                    {/* Category */}
                    <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {room.category}
                    </td>

                    {/* Rating Badge */}
                    <td className="py-2.5 px-3 text-center">
                      <RatingBadge rating={room.rating} />
                    </td>

                    {/* Active Users */}
                    <td className="py-2.5 px-3 text-right">
                      <span className="inline-flex items-center justify-end gap-1.5 font-mono text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200">
                        <Users className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        {room.activeUsersCount}
                      </span>
                    </td>

                    {/* Active Cameras */}
                    <td className="py-2.5 px-3 text-right">
                      <span className="inline-flex items-center justify-end gap-1.5 font-mono text-xs font-medium tabular-nums text-sky-700 dark:text-sky-400">
                        <Video className="w-3.5 h-3.5 text-sky-600/80 dark:text-sky-400/80" />
                        {room.activeCamerasCount}
                      </span>
                    </td>

                    {/* Join Stage + Owner Delete Action */}
                    <td className="py-2.5 pl-3 pr-5 text-right">
                      <div
                        className="inline-flex items-center justify-end gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isAdmin &&
                          (confirmDeleteId === room.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteRoom(room.id);
                                setConfirmDeleteId(null);
                              }}
                              className="h-7 px-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold whitespace-nowrap"
                            >
                              {t('confirm')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(room.id)}
                              title={`Permanently delete "${room.title}"`}
                              aria-label={`Permanently delete ${room.title}`}
                              className="h-7 w-7 rounded-md border border-rose-500/30 text-rose-500 hover:bg-rose-500/15 inline-flex items-center justify-center transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}

                        <button
                          type="button"
                          onClick={() => onJoinRoom(room.id)}
                          className="h-7 px-3 rounded-md bg-slate-900 dark:bg-blue-600 hover:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                        >
                          {t('joinStage')}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>

      {/* Right Sidebar: Collapsible Live Pals List */}
      <aside
        className={`shrink-0 border-l border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0F131C] flex flex-col transition-all duration-150 ${
          palsCollapsed ? 'w-12' : 'w-64 lg:w-72'
        }`}
        aria-label="Pals and community list"
      >
        {palsCollapsed ? (
          <div className="flex flex-col items-center py-3 gap-4">
            <button
              type="button"
              onClick={() => setPalsCollapsed(false)}
              title="Expand Pals List"
              aria-label="Expand Pals List"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <PanelRightOpen className="w-4 h-4" />
            </button>
            <div className="flex flex-col items-center gap-1">
              <Users className="w-4 h-4 text-slate-400 dark:text-slate-500" />
              <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {totalOnlinePals}
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="px-3.5 py-3 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50 truncate">
                  {t('palsTitle')}
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-emerald-600 dark:text-emerald-400">
                  {totalOnlinePals} {t('onlineCount')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPalsCollapsed(true)}
                title="Collapse Pals List"
                aria-label="Collapse Pals List"
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <PanelRightClose className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800/70 shrink-0">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={palSearch}
                  onChange={(e) => setPalSearch(e.target.value)}
                  placeholder={t('filterPals')}
                  aria-label={t('filterPals')}
                  className="w-full h-7 pl-8 pr-2.5 text-xs rounded-md bg-slate-100 dark:bg-[#161C28] border border-slate-200/70 dark:border-slate-800 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
              {pals.length === 0 ? (
                <div className="px-2 py-6 text-center">
                  <Users className="w-7 h-7 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t('noOtherMembers')}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    {t('noOtherMembersDesc')}
                  </p>
                </div>
              ) : (
                <>
                  <div>
                    <div className="px-2 mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <span>{t('statusOnline')}</span>
                      <span className="font-mono tabular-nums">{onlinePals.length}</span>
                    </div>
                    <div className="space-y-0.5">
                      {onlinePals.map((pal) => (
                        <div
                          key={pal.id}
                          className="group px-2 py-2 rounded-lg hover:bg-slate-100/90 dark:hover:bg-[#161C29] transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative w-7 h-7 rounded-md bg-slate-200/80 dark:bg-[#1D2536] text-slate-800 dark:text-slate-100 font-display text-[11px] font-bold flex items-center justify-center shrink-0 overflow-hidden">
                              {pal.avatarUrl ? (
                                <img
                                  src={pal.avatarUrl}
                                  alt={pal.nickname}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                pal.initials
                              )}
                            </div>
                            <div className="min-w-0 leading-tight">
                              <div className="flex items-center gap-1">
                                {pal.platformRole === 'owner' ? (
                                  <RoyalCrownBadge size="xs" />
                                ) : pal.platformRole === 'admin' ? (
                                  <AdminRedBadge size="xs" />
                                ) : pal.isVip ? (
                                  <RoyalCrownBadge size="xs" className="opacity-75" />
                                ) : null}
                                <span
                                  className={`text-xs font-semibold truncate ${getNickStyleClass(
                                    pal.nickColor,
                                    pal.nickGradient
                                  )}`}
                                >
                                  {pal.nickname}
                                </span>
                              </div>
                              {pal.currentRoomId ? (
                                <button
                                  type="button"
                                  onClick={() => onJoinRoom(pal.currentRoomId!)}
                                  title={`Follow ${pal.nickname} into ${pal.currentRoomTitle}`}
                                  className="block text-[11px] text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-[138px] text-left transition-colors"
                                >
                                  In: {pal.currentRoomTitle}
                                </button>
                              ) : (
                                <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {pal.statusText}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenDm({
                                id: pal.id,
                                nickname: pal.nickname,
                                initials: pal.initials,
                                nickColor: pal.nickColor,
                                isVip: pal.isVip,
                                isOnline: pal.isOnline,
                                subtitle: pal.currentRoomTitle
                                  ? `In ${pal.currentRoomTitle}`
                                  : pal.statusText,
                              })
                            }
                            title={`Private message ${pal.nickname}`}
                            aria-label={`Private message ${pal.nickname}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-500/10 transition-colors shrink-0"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {offlinePals.length > 0 && (
                    <div>
                      <div className="px-2 mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <span>Offline</span>
                        <span className="font-mono tabular-nums">{offlinePals.length}</span>
                      </div>
                      <div className="space-y-0.5">
                        {offlinePals.map((pal) => (
                          <div
                            key={pal.id}
                            className="group px-2 py-1.5 rounded-lg hover:bg-slate-100/70 dark:hover:bg-[#141925] transition-colors flex items-center justify-between gap-2 opacity-75 hover:opacity-100"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-[#151A25] text-slate-500 dark:text-slate-400 font-display text-[11px] font-bold flex items-center justify-center shrink-0 overflow-hidden">
                                {pal.avatarUrl ? (
                                  <img
                                    src={pal.avatarUrl}
                                    alt={pal.nickname}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  pal.initials
                                )}
                              </div>
                              <div className="min-w-0 leading-tight">
                                <div className="flex items-center gap-1">
                                  {pal.platformRole === 'owner' ? (
                                    <RoyalCrownBadge size="xs" />
                                  ) : pal.platformRole === 'admin' ? (
                                    <AdminRedBadge size="xs" />
                                  ) : null}
                                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400 truncate">
                                    {pal.nickname}
                                  </span>
                                </div>
                                <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                                  {pal.lastSeen || 'Offline'}
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onOpenDm({
                                  id: pal.id,
                                  nickname: pal.nickname,
                                  initials: pal.initials,
                                  nickColor: pal.nickColor,
                                  isVip: pal.isVip,
                                  isOnline: false,
                                  subtitle: 'Offline — message saved to thread',
                                })
                              }
                              title={`Message ${pal.nickname}`}
                              aria-label={`Private message ${pal.nickname}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-500/10 transition-colors shrink-0"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </aside>
    </div>
  );
};
