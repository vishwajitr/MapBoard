'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Category, Feed, FeedItem } from '@/lib/types';
import { rememberReceipts, savedIds, sessionId, setSession, toggleSaved, track, trackViewOnce } from '@/lib/client';
import { categoryIcon, type IconName } from '@/lib/icons';
import { AREA_LAT, AREA_LNG, MAP_STYLE } from '@/lib/mapStyle';
import Icon from './Icon';
import { safeUrl } from '@/lib/safeUrl';

const CATEGORY_FILTERS: { id: Category; label: string }[] = [
  { id: 'food', label: 'Food' },
  { id: 'beauty', label: 'Beauty' },
  { id: 'tuition', label: 'Tuition' },
  { id: 'health', label: 'Health' },
  { id: 'fashion', label: 'Fashion' },
  { id: 'services', label: 'Services' },
  { id: 'creator', label: 'Creators' },
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORY_FILTERS.map((f) => [f.id, f.label])) as Record<Category, string>;

const fmtDistance = (m: number) => (m < 0 ? 'Shared link' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const digits = (phone: string) => phone.replace(/\D/g, '');
const cleanName = (name: string) => name.replace(/^\[Demo\]\s*/, '');
const initials = (name: string) => cleanName(name).split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** 12-hour label for "Open till 10:30 pm". */
function fmtTime(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}
function hoursLabel(item: FeedItem) {
  const { hoursOpen, hoursClose } = item.listing;
  if (!hoursOpen || !hoursClose || hoursOpen === hoursClose || item.openNow === null) return null;
  return item.openNow ? `Open till ${fmtTime(hoursClose)}` : `Opens ${fmtTime(hoursOpen)}`;
}

function pinElement(item: FeedItem, onClick: () => void): HTMLElement {
  const l = item.listing;
  const el = document.createElement('button');
  el.className = `pin pin-${item.format}`;
  el.setAttribute('aria-label', `${l.name}${item.format === 'boost' ? ', promoted' : item.format === 'creator' ? ', creator' : ''}`);
  const face = document.createElement('span');
  face.className = 'pin-face';
  const photoUrl = safeUrl(l.photoUrl);
  if (item.format !== 'basic' && photoUrl) {
    face.style.backgroundImage = `url("${encodeURI(photoUrl)}")`;
  } else if (item.format === 'basic') {
    face.innerHTML = categoryIcon(l.category, 15); // constant markup from lib/icons
  } else {
    face.textContent = initials(l.name);
  }
  el.appendChild(face);
  el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return el;
}

function billboardElement(item: FeedItem, onClick: () => void): HTMLElement {
  const el = document.createElement('button');
  el.className = 'billboard';
  el.setAttribute('aria-label', `Billboard: ${item.listing.name}`);
  const board = document.createElement('span');
  board.className = 'billboard-board';
  const h = document.createElement('strong');
  h.textContent = item.headline ?? item.listing.offer ?? cleanName(item.listing.name);
  const s = document.createElement('small');
  s.textContent = `${cleanName(item.listing.name)} · Ad`;
  board.append(h, s);
  const post = document.createElement('span');
  post.className = 'billboard-post';
  el.append(board, post);
  el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return el;
}

type Tab = 'map' | 'nearby' | 'saved';

export default function MapApp() {
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const fetchSeq = useRef(0);

  const [feed, setFeed] = useState<Feed | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [openNow, setOpenNow] = useState(false);
  const [nearOnly, setNearOnly] = useState(false);
  const [selected, setSelected] = useState<FeedItem | null>(null);
  const [tab, setTab] = useState<Tab>('map');
  const [saved, setSaved] = useState<string[]>([]);
  const [spotlight, setSpotlight] = useState<FeedItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = useCallback((item: FeedItem) => {
    setSelected(item);
    track({ listingId: item.listing.id, placementId: item.placementId, type: 'tap' });
  }, []);

  const load = useCallback(async () => {
    const m = map.current;
    if (!m) return;
    const c = m.getCenter();
    const halfDiag = c.distanceTo(m.getBounds().getNorthEast());
    const radius = nearOnly ? 1000 : Math.min(5000, Math.max(1500, Math.round(halfDiag)));
    const qs = new URLSearchParams({
      lat: c.lat.toFixed(5), lng: c.lng.toFixed(5), radius: String(radius),
      categories: categories.join(','), openNow: openNow ? '1' : '0', sessionId: sessionId(),
    });
    const seq = ++fetchSeq.current;
    try {
      const res = await fetch(`/api/feed?${qs}`);
      if (!res.ok) throw new Error(String(res.status));
      const data: Feed = await res.json();
      setSession(data.session);
      rememberReceipts([...data.pins, ...data.billboards, data.spotlight, data.dealOfTheDay], data.session);
      if (seq !== fetchSeq.current) return;
      setFeed(data);
      // The server shows a spotlight once per session; keep it for the rest of this visit.
      if (data.spotlight) setSpotlight((cur) => cur ?? data.spotlight);
      setError(null);
    } catch {
      setError('Could not load deals. Check your connection.');
    }
  }, [categories, openNow, nearOnly]);

  useEffect(() => {
    if (!mapEl.current || map.current) return;
    const m = new maplibregl.Map({
      container: mapEl.current,
      style: MAP_STYLE,
      center: [AREA_LNG, AREA_LAT],
      zoom: 15,
      minZoom: 12,
      maxZoom: 19,
      attributionControl: { compact: true },
    });
    map.current = m;
    setSaved(savedIds());

    // Shared links and QR standees: /?shop=<listing id> opens that shop's card.
    const shopId = new URLSearchParams(window.location.search).get('shop');
    if (shopId) {
      fetch(`/api/listings/${encodeURIComponent(shopId)}?sessionId=${encodeURIComponent(sessionId())}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { item: FeedItem; session: string } | null) => {
          if (!data) { setError('That shop is not on the map right now.'); return; }
          const { item } = data;
          setSession(data.session);
          rememberReceipts([item], data.session);
          m.jumpTo({ center: [item.listing.lng, item.listing.lat], zoom: 17 });
          open(item);
        })
        .catch(() => {});
    }
    return () => { m.remove(); map.current = null; };
  }, [open]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    let t: ReturnType<typeof setTimeout>;
    const onMove = () => { clearTimeout(t); t = setTimeout(load, 250); };
    // Don't wait for tiles: the feed can draw as soon as the map knows its viewport.
    load();
    m.on('moveend', onMove);
    return () => { clearTimeout(t); m.off('moveend', onMove); };
  }, [load]);

  useEffect(() => {
    const m = map.current;
    if (!m || !feed) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = [];
    const bounds = m.getBounds();

    for (const item of [...feed.pins].reverse()) {
      const at: [number, number] = [item.listing.lng, item.listing.lat];
      markers.current.push(
        new maplibregl.Marker({ element: pinElement(item, () => open(item)), anchor: 'bottom' }).setLngLat(at).addTo(m),
      );
      if (bounds.contains(at)) trackViewOnce(item.listing.id, item.placementId);
    }

    // Up to five billboards share one zone; they take turns each minute.
    const byZone = new Map<string, FeedItem[]>();
    feed.billboards.forEach((b) => byZone.set(b.zoneId!, [...(byZone.get(b.zoneId!) ?? []), b]));
    const minute = Math.floor(Date.now() / 60_000);
    for (const list of byZone.values()) {
      const item = list[minute % list.length];
      if (!item.anchor) continue;
      const at: [number, number] = [item.anchor.lng, item.anchor.lat];
      markers.current.push(
        new maplibregl.Marker({ element: billboardElement(item, () => open(item)), anchor: 'bottom' }).setLngLat(at).addTo(m),
      );
      if (bounds.contains(at)) track({ listingId: item.listing.id, placementId: item.placementId, type: 'view' });
    }
  }, [feed, open]);

  // A spotlight counts as seen when the Nearby list shows it.
  useEffect(() => {
    if (tab === 'nearby' && spotlight) trackViewOnce(spotlight.listing.id, spotlight.placementId);
  }, [tab, spotlight]);

  const locate = () => {
    if (!navigator.geolocation) return;
    // Location stays on the device: it only moves the map.
    navigator.geolocation.getCurrentPosition(
      (p) => map.current?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 16 }),
      () => setError('Location is off. Showing the default map area.'),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const toggleCategory = (c: Category) =>
    setCategories((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]));

  const listItems = useMemo(() => {
    if (!feed) return [];
    return tab === 'saved' ? feed.pins.filter((p) => saved.includes(p.listing.id)) : feed.pins;
  }, [feed, tab, saved]);

  const focus = (item: FeedItem) => {
    const at = item.format === 'billboard' && item.anchor ? item.anchor : item.listing;
    map.current?.flyTo({ center: [at.lng, at.lat], zoom: 17 });
    setTab('map');
    open(item);
  };

  const chip = (on: boolean, label: string, onClick: () => void, icon?: IconName) => (
    <button key={label} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>
      {icon && <Icon name={icon} size={15} />}
      {label}
    </button>
  );

  const peek = feed?.pins.slice(0, 2) ?? [];

  return (
    <div className="app">
      <div ref={mapEl} className="map" />

      <header className="topbar">
        <div className="brand">
          <span className="logo"><Icon name="logo" size={18} /></span>
          <div className="brand-text">
            <strong>sweetspots.tech</strong>
            <span>Local deals across India</span>
          </div>
          <a className="join-link" href="/join">List your shop</a>
        </div>
        <div className="chips" role="toolbar" aria-label="Filters">
          {chip(openNow, 'Open now', () => setOpenNow((v) => !v), 'clock')}
          {chip(nearOnly, 'Within 1 km', () => setNearOnly((v) => !v), 'near')}
          {CATEGORY_FILTERS.map((f) => chip(categories.includes(f.id), f.label, () => toggleCategory(f.id)))}
        </div>
        {feed?.dealOfTheDay && (
          <button className="deal-strip" onClick={() => focus(feed.dealOfTheDay!)}>
            <span className="tag tag-gold">Deal of the day</span>
            <span className="deal-text">
              <b>{cleanName(feed.dealOfTheDay.listing.name)}</b> · {feed.dealOfTheDay.listing.offer}
            </span>
          </button>
        )}
        {error && <div className="toast" role="status">{error}</div>}
      </header>

      <button className="fab" onClick={locate} aria-label="Centre on my location"><Icon name="locate" size={22} /></button>

      <section className={`sheet bottom-sheet ${tab !== 'map' ? 'expanded' : ''}`} aria-label="Places">
        <div className="sheet-handle" />
        {tab === 'map' && (
          <>
            <div className="sheet-head">
              <strong className="display">{feed ? `${feed.pins.length} places near you` : 'Finding places…'}</strong>
              <button className="link" onClick={() => setTab('nearby')}>See list</button>
            </div>
            <div className="peek">
              {peek.map((p) => (
                <button key={p.listing.id} className="peek-card" onClick={() => focus(p)}>
                  <span className={`kicker kicker-${p.format}`}>
                    {p.format === 'boost' ? 'Promoted · ' : p.format === 'creator' ? 'Creator · ' : ''}{fmtDistance(p.distanceM)}
                  </span>
                  <b>{cleanName(p.listing.name)}</b>
                  <span className="muted">{p.listing.offer ?? hoursLabel(p) ?? CATEGORY_LABEL[p.listing.category]}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {tab !== 'map' && (
          <div className="list">
            <h2 className="display">{tab === 'saved' ? 'Saved places' : 'Near you'}</h2>
            {tab === 'nearby' && spotlight && (
              <button className="spotlight" onClick={() => focus(spotlight)}>
                <span className="tag tag-gold">Spotlight · Sponsored</span>
                <strong className="display">{spotlight.headline ?? spotlight.listing.offer}</strong>
                <span>{cleanName(spotlight.listing.name)} · {fmtDistance(spotlight.distanceM)}</span>
              </button>
            )}
            {!listItems.length && (
              <p className="muted">{tab === 'saved' ? 'Tap the heart on a shop to save it here.' : 'Nothing here yet. Try zooming out or clearing filters.'}</p>
            )}
            <ul>
              {listItems.map((p) => (
                <li key={p.listing.id}>
                  <button className="row-card" onClick={() => focus(p)}>
                    <span className={`badge badge-${p.format}`}>
                      {p.format === 'basic'
                        ? <span className="icon" dangerouslySetInnerHTML={{ __html: categoryIcon(p.listing.category, 20) }} />
                        : initials(p.listing.name)}
                    </span>
                    <span className="row-body">
                      <span className="row-title">
                        <b>{cleanName(p.listing.name)}</b>
                        {p.format === 'boost' && <span className="label">Promoted</span>}
                        {p.format === 'creator' && <span className="label">Creator</span>}
                      </span>
                      {p.listing.offer && <span className="offer">{p.listing.offer}</span>}
                      <span className="muted">
                        {fmtDistance(p.distanceM)}
                        {hoursLabel(p) && ` · ${hoursLabel(p)}`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <nav className="tabs-nav" aria-label="Sections">
          {([['map', 'Map', 'map'], ['nearby', 'Nearby', 'list'], ['saved', 'Saved', 'heart']] as const).map(([id, label, icon]) => (
            <button key={id} className={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
              <Icon name={icon} size={22} />
              {label}{id === 'saved' && saved.length ? ` (${saved.length})` : ''}
            </button>
          ))}
        </nav>
      </section>

      {selected && (
        <ListingCard
          item={selected}
          saved={saved.includes(selected.listing.id)}
          onSave={() => setSaved(toggleSaved(selected.listing.id, selected.placementId))}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function ListingCard({ item, saved, onSave, onClose }: { item: FeedItem; saved: boolean; onSave: () => void; onClose: () => void }) {
  const l = item.listing;
  const act = (type: 'call' | 'whatsapp' | 'directions' | 'instagram') =>
    track({ listingId: l.id, placementId: item.placementId, type }, { flushNow: true });
  const [reported, setReported] = useState(false);
  const wa = `https://wa.me/${digits(l.whatsapp ?? l.phone)}?text=${encodeURIComponent(`Hi, I saw ${cleanName(l.name)} on sweetspots.tech.`)}`;
  const photo = safeUrl(item.imageUrl) ?? safeUrl(l.photoUrl);
  const reel = safeUrl(l.reelUrl);
  const hours = hoursLabel(item);

  return (
    <div className="card-backdrop" onClick={onClose}>
      <section className="sheet card" aria-label={l.name} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="close" onClick={onClose} aria-label="Close"><Icon name="close" size={22} /></button>
        {photo && <img className="card-photo" src={photo} alt="" />}
        <div className="card-head">
          <div className="card-title">
            <h2 className="display">{cleanName(l.name)}</h2>
            <p className="muted">
              {CATEGORY_LABEL[l.category]}{item.distanceM >= 0 && ` · ${fmtDistance(item.distanceM)}`}
              {item.openNow === true && <b className="open"> · Open now</b>}
              {item.openNow === false && <b className="closed"> · Closed</b>}
              {hours && ` · ${hours.replace('Open till', 'till')}`}
            </p>
            {item.format === 'billboard' && <p className="muted">Billboard on {item.roadName}</p>}
            {item.format !== 'basic' && <span className="label">Promoted</span>}
          </div>
          <button className={`save ${saved ? 'on' : ''}`} onClick={onSave} aria-label={saved ? 'Remove from saved' : 'Save'} aria-pressed={saved}>
            <Icon name="heart" />
          </button>
        </div>
        {l.offer && (
          <div className="card-offer">
            <span>Today&apos;s offer</span>
            <strong>{l.offer}</strong>
          </div>
        )}
        {reel && (
          <a className="reel" href={reel} target="_blank" rel="noopener noreferrer"><Icon name="play" size={16} /> Watch reel</a>
        )}
        <div className="actions">
          <a className="btn primary" href={`tel:${l.phone}`} onClick={() => act('call')}><Icon name="phone" size={18} />Call</a>
          <a className="btn wa" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => act('whatsapp')}><Icon name="chat" size={18} />WhatsApp</a>
          <a className="btn" href={`https://www.google.com/maps/dir/?api=1&destination=${l.lat},${l.lng}`} target="_blank" rel="noopener noreferrer" onClick={() => act('directions')}>
            <Icon name="directions" size={18} />Directions
          </a>
          {l.instagram && (
            <a className="btn" href={`https://instagram.com/${l.instagram}`} target="_blank" rel="noopener noreferrer" onClick={() => act('instagram')}>
              <Icon name="instagram" size={18} />Instagram
            </a>
          )}
        </div>
        <button
          className="report"
          disabled={reported}
          onClick={() => { track({ listingId: l.id, type: 'report' }, { flushNow: true }); setReported(true); }}
        >
          {reported ? 'Thanks. We will check this listing.' : 'Report wrong or misleading listing'}
        </button>
      </section>
    </div>
  );
}
