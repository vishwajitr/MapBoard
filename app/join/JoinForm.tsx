'use client';

import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MLMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { CATEGORIES } from '@/lib/types';
import { AREA_LAT, AREA_LNG, MAP_STYLE } from '@/lib/mapStyle';
import Icon from '@/components/Icon';

interface Zone { id: string; road_name: string; price_week: number; free_slots: number }
type Pos = { lat: number; lng: number; source: 'pin' | 'gps'; acc?: number };

const SHOP_PLANS = [
  { id: 'free', title: 'Free', price: '₹0', desc: 'Pin with photo, offer, Call and WhatsApp buttons.', note: 'Launch offer: Boost free for 60 days' },
  { id: 'boost_week', title: 'Boost', price: '₹99 / week', desc: 'Big logo pin, top of the Nearby list.' },
  { id: 'boost_month', title: 'Boost · month', price: '₹299 / month', desc: 'Same as Boost, for a month.' },
  { id: 'billboard_week', title: 'Road billboard', price: 'from ₹199 / week', desc: 'A fixed board on a busy road. Only 5 per road.' },
  { id: 'spotlight_day', title: 'Spotlight', price: '₹49 / day', desc: 'One full-width card per visit for people within 2 km.' },
];
const CREATOR_PLANS = [
  { id: 'free', title: 'Free', price: '₹0', desc: 'Your pin with reel links.', note: 'Launch offer: Creator pin free for a month' },
  { id: 'creator_month', title: 'Creator pin', price: '₹149 / month', desc: 'Face pin, reel links, listed under Creators.' },
];

export default function JoinForm() {
  const formRef = useRef<HTMLFormElement>(null);
  const errorsRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const marker = useRef<Marker | null>(null);

  const [step, setStep] = useState<1 | 2>(1);
  const [kind, setKind] = useState<'shop' | 'creator'>('shop');
  const [plan, setPlan] = useState('free');
  const [pos, setPos] = useState<Pos | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [zones, setZones] = useState<Zone[]>([]);
  const [zonesLoading, setZonesLoading] = useState(false);
  const [zoneLoadError, setZoneLoadError] = useState(false);
  const zonesRequest = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState<null | { ownerUrl: string; paid: boolean }>(null);

  async function loadZones(location: Pos) {
    zonesRequest.current?.abort();
    const controller = new AbortController();
    zonesRequest.current = controller;
    setZones([]);
    setZonesLoading(true);
    setZoneLoadError(false);
    try {
      const params = new URLSearchParams({ lat: String(location.lat), lng: String(location.lng) });
      const res = await fetch(`/api/zones?${params}`, { signal: controller.signal });
      if (!res.ok) throw new Error('Could not load billboard locations');
      const nearby: Zone[] = await res.json();
      if (controller.signal.aborted) return;
      setZones(nearby);
      if (!nearby.length) setPlan((current) => current === 'billboard_week' ? 'free' : current);
    } catch {
      if (controller.signal.aborted) return;
      setZones([]);
      setZoneLoadError(true);
      setPlan((current) => current === 'billboard_week' ? 'free' : current);
    } finally {
      if (!controller.signal.aborted) setZonesLoading(false);
    }
  }

  const setPosition = (location: Pos) => {
    setPos(location);
    void loadZones(location);
  };

  useEffect(() => {
    if (errors.length) errorsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [errors]);

  // The map only loads when needed (saves data on slow phones).
  useEffect(() => {
    if (!showMap || !mapEl.current || map.current) return;
    const m = new maplibregl.Map({
      container: mapEl.current, style: MAP_STYLE,
      center: pos ? [pos.lng, pos.lat] : [AREA_LNG, AREA_LAT], zoom: pos ? 17 : 15,
    });
    m.on('click', (e) => setPosition({ lat: e.lngLat.lat, lng: e.lngLat.lng, source: 'pin' }));
    map.current = m;
    return () => { m.remove(); map.current = null; marker.current = null; };
  }, [showMap]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m || !pos) return;
    if (!marker.current) {
      const mk = new maplibregl.Marker({ draggable: true, color: '#d9502b' }).setLngLat([pos.lng, pos.lat]).addTo(m);
      mk.on('dragend', () => {
        const ll = mk.getLngLat();
        setPosition({ lat: ll.lat, lng: ll.lng, source: 'pin' });
      });
      marker.current = mk;
    } else {
      marker.current.setLngLat([pos.lng, pos.lat]);
    }
  }, [pos, showMap]);

  const useGps = () => {
    if (!navigator.geolocation) { setShowMap(true); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPosition({ lat: p.coords.latitude, lng: p.coords.longitude, source: 'gps', acc: p.coords.accuracy });
        setShowMap(true);
        map.current?.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 17 });
      },
      () => { setErrors(['Could not get your location. Tap the map to drop your pin instead.']); setShowMap(true); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const next = () => {
    const f = formRef.current!;
    if (!f.reportValidity()) return;
    if (!pos) { setErrors(['Tell us where you are: use your location, or drop a pin on the map.']); return; }
    setErrors([]);
    setStep(2);
    window.scrollTo({ top: 0 });
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step === 1) return next();
    const f = new FormData(e.currentTarget);
    const body = {
      ...Object.fromEntries(f.entries()),
      kind,
      category: kind === 'creator' ? 'creator' : f.get('category'),
      plan,
      lat: pos!.lat, lng: pos!.lng, locationSource: pos!.source, gpsAccuracyM: pos!.acc,
      consent: f.get('consent') === 'on',
    };
    setBusy(true);
    setErrors([]);
    try {
      const res = await fetch('/api/listings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.issues
          ? [...new Set(data.issues.map((i: { path: string; message: string }) =>
              i.path === 'lat' || i.path === 'lng' ? i.message : `${i.path}: ${i.message}`,
            ))]
          : [data.error]);
        if (data.issues?.some((i: { path: string }) => !['plan', 'zoneId', 'headline', 'consent'].includes(i.path))) setStep(1);
        return;
      }
      setDone({ ownerUrl: data.ownerUrl, paid: !!data.placement && data.placement.price_inr > 0 });
      window.scrollTo({ top: 0 });
    } catch {
      setErrors(['Network error. Please try again.']);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    const link = `${window.location.origin}${done.ownerUrl}`;
    return (
      <div className="success">
        <h2>Thanks! Your listing is being checked.</h2>
        <p>It usually goes live within a few hours. We will message you on WhatsApp.</p>
        {done.paid && <p>You pay by UPI only after it is approved. No auto-debit.</p>}
        <p><b>Your private stats page:</b> see how many people saw, opened and saved your deal, and change your offer any time.</p>
        <a className="btn primary" href={done.ownerUrl}>Open my stats page</a>
        <a className="btn wa" href={`https://wa.me/?text=${encodeURIComponent(`My sweetspots.tech stats: ${link}`)}`} target="_blank" rel="noreferrer">
          Save the link to my WhatsApp
        </a>
        <p className="muted">Keep this link private. Anyone with it can change your offer.</p>
      </div>
    );
  }

  const plans = kind === 'creator'
    ? CREATOR_PLANS
    : zones.length > 0
      ? SHOP_PLANS
      : SHOP_PLANS.filter((p) => p.id !== 'billboard_week');

  return (
    <>
      <div className="steps" aria-label={`Step ${step} of 2`}>
        <span className="on" /><span className={step === 2 ? 'on' : ''} />
      </div>
      <form ref={formRef} className="form" onSubmit={submit}>
        {/* Step 1 stays mounted (hidden) so its values are still submitted in step 2. */}
        <div className="form" style={{ display: step === 1 ? 'grid' : 'none', marginTop: 0 }}>
          <h1>List your {kind === 'shop' ? 'shop' : 'profile'}</h1>
          <p className="muted">2 minutes. Free for the first 30 shops. Or send &ldquo;Hi&rdquo; on WhatsApp and we fill it in.</p>
          <div className="segmented">
            <button type="button" className={kind === 'shop' ? 'on' : ''} onClick={() => { setKind('shop'); setPlan('free'); }}>I run a shop</button>
            <button type="button" className={kind === 'creator' ? 'on' : ''} onClick={() => { setKind('creator'); setPlan('free'); }}>I&apos;m a creator</button>
          </div>
          <label className="field">{kind === 'shop' ? 'Shop name' : 'Your name or handle'}
            <input className="input" name="name" required minLength={2} maxLength={80} /></label>
          <div className="two">
            {kind === 'shop' && (
              <label className="field">Category
                <select name="category" required defaultValue="">
                  <option value="" disabled>Choose…</option>
                  {CATEGORIES.filter((c) => c !== 'creator').map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
                </select></label>
            )}
            <label className="field">WhatsApp number
              <input className="input" name="phone" type="tel" inputMode="tel" placeholder="98xxxxxxxx" required pattern="[0-9 +\-]{10,16}" /></label>
          </div>
          <label className="field">{kind === 'shop' ? "Today's offer" : 'What you post about'} <small>One line people see on your pin</small>
            <input className="input" name="offer" maxLength={120} placeholder={kind === 'shop' ? 'Kaju katli ₹50 off per kg' : 'Street food under ₹50'} /></label>
          <div className="two">
            <label className="field">Photo link <small>optional</small>
              <input className="input" name="photoUrl" type="url" placeholder="https://…" /></label>
            <label className="field">Instagram <small>optional</small>
              <input className="input" name="instagram" placeholder="@yourshop" /></label>
          </div>
          {kind === 'creator' && (
            <label className="field">Latest reel link <small>optional</small>
              <input className="input" name="reelUrl" type="url" placeholder="https://instagram.com/reel/…" /></label>
          )}
          {kind === 'shop' && (
            <>
              <label className="field">Address <small>optional</small>
                <input className="input" name="address" maxLength={200} placeholder="Shop no., building, road" /></label>
              <div className="two">
                <label className="field">Opens<input className="input" name="hoursOpen" type="time" /></label>
                <label className="field">Closes<input className="input" name="hoursClose" type="time" /></label>
              </div>
            </>
          )}
          <div className="locate-box">
            <span className="field">{kind === 'shop' ? 'Where is your shop?' : 'Your area'}</span>
            <button type="button" className={`btn ${pos?.source === 'gps' ? 'done' : 'gold'}`} onClick={useGps}>
              <Icon name="locate" size={18} />
              {pos?.source === 'gps' ? `Location set from GPS (±${Math.round(pos.acc ?? 0)} m)` : kind === 'shop' ? "I'm in my shop now: use my location" : 'Use my location'}
            </button>
            {showMap && <div className="picker" ref={mapEl} />}
            {showMap && pos && <small className="muted">Not quite right? Drag the pin or tap the map.</small>}
            {!showMap && <button type="button" className="link" onClick={() => setShowMap(true)}>Not at the shop? Drop a pin on the map</button>}
          </div>
          <button type="button" className="btn primary" onClick={next}>Next: choose a plan</button>
        </div>

        {step === 2 && (
          <>
            <button type="button" className="link" style={{ justifySelf: 'start' }} onClick={() => setStep(1)}>Back</button>
            <h1>Choose a plan</h1>
            <p className="muted">Weekly prices. You pay by UPI only after we approve your listing. No auto-debit, stop any week.</p>
            {kind === 'shop' && zonesLoading && <p className="muted" role="status">Checking billboard availability near this pin…</p>}
            {kind === 'shop' && !zonesLoading && zoneLoadError && <p className="error" role="alert">Could not check nearby billboard availability. You can still choose another plan.</p>}
            {kind === 'shop' && !zonesLoading && !zoneLoadError && zones.length === 0 && <p className="muted">No billboard locations are set up near this pin yet. Other plans are available across India.</p>}
            <div className="plans" role="radiogroup" aria-label="Plans">
              {plans.map((p) => (
                <label key={p.id} className="plan">
                  <input type="radio" name="planChoice" value={p.id} checked={plan === p.id} onChange={() => setPlan(p.id)} />
                  <span className="plan-body">
                    <span className="plan-top"><span>{p.title}</span><span>{p.price}</span></span>
                    <small>{p.desc}</small>
                    {'note' in p && p.note && <span className="plan-note">{p.note}</span>}
                  </span>
                </label>
              ))}
            </div>
            {plan === 'billboard_week' && (
              <label className="field">Pick a road
                <select name="zoneId" required defaultValue="">
                  <option value="" disabled>Choose a road…</option>
                  {zones.map((z) => (
                    <option key={z.id} value={z.id} disabled={z.free_slots <= 0}>
                      {z.road_name} · ₹{z.price_week}/week · {z.free_slots > 0 ? `${z.free_slots} of 5 left` : 'full'}
                    </option>
                  ))}
                </select></label>
            )}
            {(plan === 'billboard_week' || plan === 'spotlight_day') && (
              <label className="field">Text on your {plan === 'billboard_week' ? 'billboard' : 'spotlight'} <small>Up to 60 letters</small>
                <input className="input" name="headline" maxLength={60} placeholder="Grand opening · 20% off this week" /></label>
            )}
            <label className="consent">
              <input type="checkbox" name="consent" required />
              <span>My details are correct, I run this business, and my listing follows sweetspots.tech rules: no alcohol, tobacco, gambling, adult or misleading offers.</span>
            </label>
            <button className="btn primary" disabled={busy}>{busy ? 'Sending…' : 'Submit for review'}</button>
            <p className="muted" style={{ textAlign: 'center', margin: 0 }}>Live within a few hours. We will WhatsApp you when it is.</p>
          </>
        )}
        {errors.length > 0 && <div ref={errorsRef} className="error" role="alert">{errors.map((e) => <div key={e}>{e}</div>)}</div>}
      </form>
    </>
  );
}
