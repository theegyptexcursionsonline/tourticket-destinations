'use client';

// Unified "Pages" admin — attraction pages, category landings, and categories
// managed from one place. Server-side search/filter/cursor pagination via
// /api/admin/pages so the list stays correct at any size.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import CouldNotLoad from '@/components/admin/CouldNotLoad';
import Link from 'next/link';
import { Plus, Edit, Trash2, Eye, Search, Loader2, Archive, Undo2, Link2, Copy } from 'lucide-react';
import Image from 'next/image';
import { useAdminTenant } from '@/contexts/AdminTenantContext';
import { storefrontPreviewUrl } from '@/lib/admin/storefrontPreviewUrl';
import { fetchJsonWithRetry } from '@/lib/admin/fetchJsonWithRetry';

type PageKind = 'attraction' | 'category-landing' | 'category';

interface UnifiedRow {
  id: string;
  tenantId: string;
  kind: PageKind;
  title: string;
  slug: string;
  description?: string;
  image?: string;
  urlType: string;
  publicPath: string;
  editHref: string;
  isPublished: boolean;
  featured: boolean;
  createdAt: string;
  updatedAt?: string;
  archivedAt?: string | null;
  createdBy?: { id?: string; name?: string; email?: string };
  updatedBy?: { id?: string; name?: string; email?: string };
}

interface Counts {
  attraction: number;
  'category-landing': number;
  category: number;
  total: number;
}

interface PagesResponse {
  success: boolean;
  data?: UnifiedRow[];
  nextCursor?: string | null;
  counts?: Counts;
  error?: string;
}

const KIND_LABELS: Record<PageKind, string> = {
  attraction: 'Attraction',
  'category-landing': 'Category 2',
  category: 'Category',
};

const KIND_BADGES: Record<PageKind, string> = {
  attraction: 'bg-blue-100 text-blue-800',
  'category-landing': 'bg-purple-100 text-purple-800',
  category: 'bg-green-100 text-green-800',
};

export default function UnifiedPagesAdmin() {
  const { selectedTenantId, getSelectedTenant, tenants } = useAdminTenant();
  const [rows, setRows] = useState<UnifiedRow[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const [duplicatingRowKey, setDuplicatingRowKey] = useState<string | null>(null);
  // Filters live in the URL so returning from an editor (back button or the
  // list link) restores the last view instead of resetting to defaults.
  const initialParams = () =>
    typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const [searchTerm, setSearchTerm] = useState(() => initialParams().get('q') || '');
  const [filterKind, setFilterKind] = useState<'all' | PageKind>(() => {
    const kind = initialParams().get('kind');
    return kind === 'attraction' || kind === 'category-landing' || kind === 'category' ? kind : 'all';
  });
  const [filterStatus, setFilterStatus] = useState<'all' | 'published' | 'draft' | 'archived'>(() => {
    const status = initialParams().get('status');
    return status === 'published' || status === 'draft' || status === 'archived' ? status : 'all';
  });
  const [sortBy, setSortBy] = useState<'created' | 'updated'>(() =>
    initialParams().get('sort') === 'updated' ? 'updated' : 'created',
  );
  const [editorFilter, setEditorFilter] = useState(() => initialParams().get('editor') || '');
  useEffect(() => {
    const params = new URLSearchParams();
    if (searchTerm.trim()) params.set('q', searchTerm.trim());
    if (filterKind !== 'all') params.set('kind', filterKind);
    if (filterStatus !== 'all') params.set('status', filterStatus);
    if (sortBy !== 'created') params.set('sort', sortBy);
    if (editorFilter.trim()) params.set('editor', editorFilter.trim());
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
  }, [searchTerm, filterKind, filterStatus, sortBy, editorFilter]);

  const requestSeq = useRef(0);
  const activeRequest = useRef<AbortController | null>(null);

  const getAuthHeaders = useCallback((): HeadersInit => ({
    'Content-Type': 'application/json',
  }), []);

  const buildQuery = useCallback((cursor?: string | null) => {
    const params = new URLSearchParams({ limit: '20' });
    params.set('tenantId', selectedTenantId || 'all');
    if (searchTerm.trim()) params.set('q', searchTerm.trim());
    if (filterKind !== 'all') params.set('kind', filterKind);
    if (filterStatus !== 'all') params.set('status', filterStatus);
    if (sortBy !== 'created') params.set('sort', sortBy);
    if (editorFilter.trim()) params.set('editor', editorFilter.trim());
    if (cursor) params.set('cursor', cursor);
    return params.toString();
  }, [searchTerm, filterKind, filterStatus, sortBy, editorFilter, selectedTenantId]);

  const fetchPage = useCallback(async (cursor: string | null, append: boolean) => {
    const seq = ++requestSeq.current;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    if (!append) setLoading(true);
    else setLoadingMore(true);
    try {
      const { response, data } = await fetchJsonWithRetry<PagesResponse>(`/api/admin/pages?${buildQuery(cursor)}`, {
        headers: getAuthHeaders(),
        signal: controller.signal,
      });
      if (seq !== requestSeq.current) return; // stale response
      if (!response.ok || !data.success) {
        setListFailed(true);
        return;
      }
      setError(null);
      setListFailed(false);
      const nextRows = data.data || [];
      setRows((prev) => (append ? [...prev, ...nextRows] : nextRows));
      setNextCursor(data.nextCursor || null);
      setCounts(data.counts || null);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (seq === requestSeq.current) setListFailed(true);
      console.error('Error fetching pages:', err);
    } finally {
      if (seq === requestSeq.current) {
        setLoading(false);
        setLoadingMore(false);
      }
      if (activeRequest.current === controller) activeRequest.current = null;
    }
  }, [buildQuery, getAuthHeaders]);

  // Debounced reload on search/filter change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchPage(null, false);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [fetchPage]);

  const deleteRow = async (row: UnifiedRow) => {
    const label = KIND_LABELS[row.kind];
    if (!window.confirm(`Are you sure you want to delete the ${label.toLowerCase()} "${row.title}"?`)) {
      return;
    }

    const endpoint = row.kind === 'category'
      ? `/api/categories/${row.id}?tenantId=${encodeURIComponent(row.tenantId)}`
      : `/api/admin/attraction-pages/${row.id}?tenantId=${encodeURIComponent(row.tenantId)}`;

    try {
      const response = await fetch(endpoint, {
        method: 'DELETE',
        headers: getAuthHeaders(),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        alert(data.error || data.message || `Failed to delete (${response.status})`);
        return;
      }
      setRows((prev) => prev.filter((entry) => entry.id !== row.id));
      setCounts((prev) => prev
        ? { ...prev, [row.kind]: Math.max(0, prev[row.kind] - 1), total: Math.max(0, prev.total - 1) }
        : prev);
    } catch (err) {
      alert('Network error');
      console.error('Error deleting page:', err);
    }
  };

  const setArchived = async (row: UnifiedRow, archived: boolean) => {
    const label = KIND_LABELS[row.kind].toLowerCase();
    if (archived && !window.confirm(`Archive the ${label} "${row.title}"? It stays available under the Archived filter.`)) {
      return;
    }

    const endpoint = row.kind === 'category'
      ? `/api/categories/${row.id}?tenantId=${encodeURIComponent(row.tenantId)}`
      : `/api/admin/attraction-pages/${row.id}?tenantId=${encodeURIComponent(row.tenantId)}`;

    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ archivedAt: archived ? new Date().toISOString() : null }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        alert(data.error || data.message || `Failed to ${archived ? 'archive' : 'restore'} (${response.status})`);
        return;
      }
      // The row no longer belongs in the current view either way.
      setRows((prev) => prev.filter((entry) => entry.id !== row.id));
    } catch (err) {
      alert('Network error');
      console.error('Error changing archive state:', err);
    }
  };

  const duplicateRow = async (row: UnifiedRow) => {
    if (row.kind === 'category' || duplicatingRowKey) return;
    const key = `${row.tenantId}-${row.kind}-${row.id}`;
    setDuplicatingRowKey(key);
    try {
      const response = await fetch('/api/admin/pages/duplicate', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ kind: row.kind, id: row.id }),
      });
      const data = await response.json().catch(() => ({})) as {
        success?: boolean;
        error?: string;
        editHref?: string;
      };
      if (!response.ok || !data.success || !data.editHref) {
        setError(data.error || `Duplicate failed (${response.status})`);
        return;
      }
      window.location.assign(data.editHref);
    } catch (error) {
      console.error('Error duplicating page:', error);
      setError('Network error while duplicating page');
    } finally {
      setDuplicatingRowKey(null);
    }
  };

  if (loading && rows.length === 0 && !error && !listFailed) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-1/4"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6">
        <div className="flex justify-between items-center mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Pages</h1>
            <p className="text-sm text-gray-500 mt-1">
              Attraction pages, category landings, and categories — all in one place
            </p>
            <p className="text-xs font-medium text-indigo-600 mt-1">
              {getSelectedTenant()?.name || 'All Brands'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/pages/internal-links"
              className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white text-slate-800 rounded-lg hover:border-slate-500 transition-colors"
            >
              <Link2 className="w-4 h-4" />
              Internal Links
            </Link>
            <Link
              href="/admin/pages/create"
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Create New Page
            </Link>
          </div>
        </div>

        {/* Filters (server-side, span the whole dataset) */}
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search pages..."
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              aria-label="Filter pages by author or editor"
              placeholder="Author or editor..."
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500"
              value={editorFilter}
              onChange={(event) => setEditorFilter(event.target.value)}
            />
          </div>

          <select
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500"
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value as typeof filterKind)}
          >
            <option value="all">All Types</option>
            <option value="attraction">Attraction</option>
            <option value="category-landing">Category 2</option>
            <option value="category">Category</option>
          </select>

          <select
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
          >
            <option value="all">All Status</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>

          <select
            aria-label="Sort pages"
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-red-500"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          >
            <option value="created">Sort: Newest First</option>
            <option value="updated">Sort: Last Modified</option>
          </select>
        </div>
      </div>

      {listFailed ? (
        <div className="mb-4"><CouldNotLoad what="Pages" note={rows.length ? 'The rows below may be out of date.' : undefined} onRetry={() => void fetchPage(null, false)} /></div>
      ) : error && (
        <div className="mb-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg">
          {error}
        </div>
      )}

      {/* Pages Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Page</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Type</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">{sortBy === 'updated' ? 'Modified' : 'Created'}</th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {rows.length === 0 && listFailed ? null : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-4 text-center text-gray-500">
                    {searchTerm || editorFilter || filterKind !== 'all' || filterStatus !== 'all'
                      ? 'No pages match your filters'
                      : 'No pages found'}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={`${row.tenantId}-${row.kind}-${row.id}`} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        {row.image ? (
                          <Image
                            className="h-12 w-12 rounded-lg object-cover"
                            src={row.image}
                            alt={row.title}
                            width={48}
                            height={48}
                          />
                        ) : (
                          <div className="h-12 w-12 rounded-lg bg-gray-100" />
                        )}
                        <div className="ml-4">
                          <div className="text-sm font-medium text-gray-900">{row.title}</div>
                          <div className="text-sm text-gray-500 truncate max-w-md">{row.description}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${KIND_BADGES[row.kind]}`}>
                        {KIND_LABELS[row.kind]}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                        row.isPublished ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
                      }`}>
                        {row.isPublished ? 'Published' : 'Draft'}
                      </span>
                      {row.featured && (
                        <span className="ml-2 inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800">
                          Featured
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      {(() => {
                        const stamp = sortBy === 'updated' ? row.updatedAt || row.createdAt : row.createdAt;
                        const actor = row.updatedBy || row.createdBy;
                        const actorLabel = actor?.name || actor?.email;
                        return (
                          <div>
                            <div>{stamp ? new Date(stamp).toLocaleDateString() : 'N/A'}</div>
                            {actorLabel ? <div className="mt-1 text-xs text-gray-400">Edited by {actorLabel}</div> : null}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={storefrontPreviewUrl(row.publicPath, {
                            tenantDomain: tenants.find((tenant) => tenant.tenantId === row.tenantId)?.domain,
                            configuredBaseUrl: process.env.NEXT_PUBLIC_BASE_URL,
                            adminOrigin: typeof window !== 'undefined' ? window.location.origin : null,
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gray-600 hover:text-gray-900 p-1 rounded"
                          title="View Page"
                        >
                          <Eye className="w-4 h-4" />
                        </Link>
                        <Link
                          href={row.editHref}
                          className="text-blue-600 hover:text-blue-900 p-1 rounded"
                          title="Edit Page"
                        >
                          <Edit className="w-4 h-4" />
                        </Link>
                        {row.kind !== 'category' && filterStatus !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => void duplicateRow(row)}
                            disabled={duplicatingRowKey === `${row.tenantId}-${row.kind}-${row.id}`}
                            className="text-indigo-600 hover:text-indigo-900 p-1 rounded disabled:cursor-wait disabled:opacity-60"
                            title="Duplicate as unpublished draft"
                            aria-label={`Duplicate ${row.title} as draft`}
                          >
                            {duplicatingRowKey === `${row.tenantId}-${row.kind}-${row.id}`
                              ? <Loader2 className="w-4 h-4 animate-spin" />
                              : <Copy className="w-4 h-4" />}
                          </button>
                        )}
                        {filterStatus === 'archived' ? (
                          <button
                            onClick={() => setArchived(row, false)}
                            className="text-emerald-600 hover:text-emerald-900 p-1 rounded"
                            title="Restore from archive"
                          >
                            <Undo2 className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            onClick={() => setArchived(row, true)}
                            className="text-amber-600 hover:text-amber-900 p-1 rounded"
                            title="Archive (keeps the page, hides it from these lists)"
                          >
                            <Archive className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => deleteRow(row)}
                          className="text-red-600 hover:text-red-900 p-1 rounded"
                          title="Delete Page"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {nextCursor && (
          <div className="px-6 py-4 border-t border-gray-200 text-center">
            <button
              onClick={() => void fetchPage(nextCursor, true)}
              disabled={loadingMore}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
              Load more
            </button>
          </div>
        )}
      </div>

      {/* Stats */}
      {counts && (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-lg shadow text-center">
            <div className="text-2xl font-bold text-gray-900">{counts.total}</div>
            <div className="text-sm text-gray-500">Total Pages</div>
          </div>
          <div className="bg-white p-4 rounded-lg shadow text-center">
            <div className="text-2xl font-bold text-blue-600">{counts.attraction}</div>
            <div className="text-sm text-gray-500">Attractions</div>
          </div>
          <div className="bg-white p-4 rounded-lg shadow text-center">
            <div className="text-2xl font-bold text-purple-600">{counts['category-landing']}</div>
            <div className="text-sm text-gray-500">Category 2 pages</div>
          </div>
          <div className="bg-white p-4 rounded-lg shadow text-center">
            <div className="text-2xl font-bold text-green-600">{counts.category}</div>
            <div className="text-sm text-gray-500">Categories</div>
          </div>
        </div>
      )}
    </div>
  );
}
