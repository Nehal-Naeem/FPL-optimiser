import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from './api';
import type { Alternative, Catalog, Imported, MinutesOverride, Pick, Player, Replacement, Result } from './types';
import './styles.css';
import { FixtureStrip } from './FixtureStrip';
import { PlayerDetails, PlayerDetailsProvider } from './PlayerDetails';
import { MinutesAssumptions, PlanSummary, RotationTable, WeeklyLineup } from './FiveWeekPlan';
import { Shirt } from './Shirt';

const positions = ['', 'Goalkeepers', 'Defenders', 'Midfielders', 'Forwards'];
const shorts = ['', 'GK', 'DEF', 'MID', 'FWD'];
const money = (n: number) => `£${(n / 10).toFixed(1)}m`;
const projected = (p: Player) => p.projections?.length ? p.projections.reduce((n,w) => n+w.expected_points,0).toFixed(1) : '—';
const gain = (n: number) => n > 0 && n < 0.1 ? '+<0.1' : `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
const date = (s: string) => new Date(s).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

const SEARCH_REPLACEMENTS = 'Finding replacements';
const SEARCH_OPTIMIZER = 'Optimizing your squad';

function SearchLoading({ title, detail }: { title: string; detail: string }) {
  return <div className="search-loading" role="status" aria-live="polite">
    <div className="search-loading-pitch" aria-hidden="true"><span className="search-loading-ball" /></div>
    <strong>{title}…</strong><p>{detail}</p>
    <div className="search-loading-bars" aria-hidden="true"><span /><span /><span /></div>
  </div>;
}

const EXPLAINER_KEY = 'touchline.howThisWorks';
function explainerStartsOpen() {
  try { return localStorage.getItem(EXPLAINER_KEY) !== 'closed'; } catch { return true; }
}
function rememberExplainer(open: boolean) {
  try { localStorage.setItem(EXPLAINER_KEY, open ? 'open' : 'closed'); } catch { /* storage unavailable: keep the default */ }
}

const RESULT_VIEWS = [['lineup', 'Weekly lineup'], ['rotation', 'Five-week rotation'], ['squad', 'Squad & budget']] as const;
type ResultView = typeof RESULT_VIEWS[number][0];

function ResultTabs({ view, onChange }: { view: ResultView; onChange: (view: ResultView) => void }) {
  function onKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    const index = RESULT_VIEWS.findIndex(([id]) => id === view);
    const next = e.key === 'ArrowRight' ? index + 1 : e.key === 'ArrowLeft' ? index - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? RESULT_VIEWS.length - 1 : undefined;
    if (next === undefined) return;
    e.preventDefault();
    const [id] = RESULT_VIEWS[(next + RESULT_VIEWS.length) % RESULT_VIEWS.length];
    onChange(id);
    document.getElementById(`result-tab-${id}`)?.focus();
  }
  return <div className="content-tabs result-tabs" role="tablist" aria-label="Optimizer result views">{RESULT_VIEWS.map(([id, title]) =>
    <button key={id} type="button" role="tab" id={`result-tab-${id}`} aria-controls={`result-panel-${id}`} aria-selected={view === id}
      tabIndex={view === id ? 0 : -1} className={view === id ? 'selected' : ''} onClick={() => onChange(id)} onKeyDown={onKeyDown}>{title}</button>)}</div>;
}

function Availability({ player }: { player: Player }) {
  const recent = player.recent;
  return <>{player.status !== 'a' && <span className="availability" title={player.news || 'Availability flagged'}>
    ⚠ {player.chance_of_playing == null ? 'Flagged' : `${player.chance_of_playing}% FPL chance`}
  </span>}{recent?.complete && recent.minutes_per_gw != null && recent.minutes_per_gw < 60 &&
    <span className="availability">Low minutes · {recent.minutes_per_gw.toFixed(0)}/GW</span>}</>;
}

function MoneyInput({ label, value, onChange, disabled = false }: {
  label: string; value: number; onChange: (n: number) => void; disabled?: boolean;
}) {
  return <label className="field">{label}<span className="money-input"><span>£</span>
    <input aria-label={label} type="number" min="0" max="1000" step="0.1" required value={value / 10}
      disabled={disabled} onChange={e => { if (Number.isFinite(e.target.valueAsNumber)) onChange(Math.round(e.target.valueAsNumber * 10)); }} />
    <span>m</span></span></label>;
}

function PlayerCard({ player, pick, onEdit }: { player: Player; pick?: Pick; onEdit?: () => void }) {
  return <article className="player-card">
    <div className="player-top"><Shirt position={player.position} /><span className="club">{player.club}</span>
      {onEdit && <button className="icon-button" aria-label={`Edit ${player.name}`} onClick={onEdit}>↗</button>}</div>
    <PlayerDetails player={player} heading /><Availability player={player} />
    <div className="player-numbers"><span>{money(player.price)}<small>Market price</small></span>
      <span className="projection-total">{projected(player)}<small>Individual 5-GW xP</small></span></div>
    {pick && <p className="sell-price">Sell {money(pick.selling_price)} {pick.estimated && <span>· estimate</span>}</p>}
    <FixtureStrip player={player} />
  </article>;
}

function Editor({ pick, players, owned, onClose, onSave }: {
  pick: Pick; players: Player[]; owned: Set<number>; onClose: () => void; onSave: (pick: Pick) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [edited, setEdited] = useState(pick);
  const current = players.find(p => p.id === pick.player_id)!;
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} onCancel={onClose} onClose={onClose} aria-labelledby="editor-title">
    <form onSubmit={e => { e.preventDefault(); onSave(edited); }}>
      <div className="section-heading"><h2 id="editor-title">Edit squad player</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Close editor">×</button></div>
      <p className="subtle">Correct your deadline snapshot. Adjust your bank separately if you made a transfer.</p>
      <label className="field">Player<select value={edited.player_id} onChange={e => {
        const player = players.find(p => p.id === Number(e.target.value))!;
        setEdited({ player_id: player.id, selling_price: player.price, estimated: true });
      }}>{players.filter(p => p.position === current.position && (!owned.has(p.id) || p.id === pick.player_id))
        .sort((a, b) => a.name.localeCompare(b.name)).map(p => <option key={p.id} value={p.id}>{p.name} · {p.club} · {money(p.price)}</option>)}</select></label>
      <MoneyInput label="Selling price" value={edited.selling_price} onChange={n => setEdited({ ...edited, selling_price: n, estimated: false })} />
      <label className="checkbox"><input type="checkbox" checked={edited.estimated} onChange={e => setEdited({ ...edited, estimated: e.target.checked })} /> Selling price is an estimate</label>
      <button className="button primary" type="submit">Save player <span aria-hidden="true">↗</span></button>
    </form>
  </dialog>;
}

function App() {
  const [catalog, setCatalog] = useState<Catalog>();
  const [team, setTeam] = useState<Imported>();
  const [squad, setSquad] = useState<Pick[]>([]);
  const [bank, setBank] = useState(0);
  const [teamId, setTeamId] = useState('');
  const [tab, setTab] = useState<'squad' | 'value' | 'optimizer'>('squad');
  const [resultView, setResultView] = useState<ResultView>('lineup');
  const [explainerOpen, setExplainerOpen] = useState(explainerStartsOpen);
  const [planWeek, setPlanWeek] = useState<number>();
  const [mode, setMode] = useState<'ideal' | 'transfers'>('transfers');
  const [minutesOverrides, setMinutesOverrides] = useState<MinutesOverride[]>([]);
  const [budget, setBudget] = useState(1000);
  const [cap, setCap] = useState(1);
  const [baselinePoints, setBaselinePoints] = useState<number>();
  const [alternatives, setAlternatives] = useState<Replacement[]>();
  const [result, setResult] = useState<Result>();
  const [editing, setEditing] = useState<number>();
  const [busy, setBusy] = useState('Loading player data');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const players = catalog?.players || [];
  const byId = new Map(players.map(p => [p.id, p]));
  const owned = new Set(squad.map(p => p.player_id));
  const selected = squad.map(p => byId.get(p.player_id)).filter((p): p is Player => !!p);
  const missing = squad.filter(p => !byId.has(p.player_id)).length;

  async function loadCatalog() {
    setError(''); setBusy('Loading player data');
    try { setCatalog(await api<Catalog>('/players')); setAlternatives(undefined); setResult(undefined); setMinutesOverrides([]); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }
  useEffect(() => { void loadCatalog(); }, []);

  function invalidate() { setAlternatives(undefined); setResult(undefined); setError(''); setNotice(''); }

  async function importTeam(e: React.FormEvent) {
    e.preventDefault(); invalidate(); setBusy('Importing squad');
    try {
      const imported = await api<Imported>(`/teams/${teamId}`);
      if (imported.dataset_version !== catalog?.dataset_version) {
        const fresh = await api<Catalog>('/players');
        if (fresh.dataset_version !== imported.dataset_version) throw new Error('Player data refreshed during import. Please try again.');
        setCatalog(fresh);
      }
      setTeam(imported); setSquad(imported.squad); setBank(imported.bank); setTab('squad');
      setNotice(imported.notice);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }

  function payload() {
    return { contract_version: 2, squad, bank, dataset_version: catalog?.dataset_version, source_gameweek: team?.source_gameweek ?? null, minutes_overrides: minutesOverrides };
  }

  async function analyze(nextSquad = squad, nextBank = bank) {
    setError(''); setBusy(SEARCH_REPLACEMENTS);
    try {
      const response = await api<{ replacements: Replacement[]; baseline_projected_points: number }>('/replacements', { ...payload(), squad: nextSquad, bank: nextBank });
      setAlternatives(response.replacements); setBaselinePoints(response.baseline_projected_points);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }

  async function runOptimizer(e: React.FormEvent) {
    e.preventDefault(); setError(''); setResult(undefined); setBusy(SEARCH_OPTIMIZER);
    try { setResultView('lineup'); setPlanWeek(undefined); setResult(await api<Result>('/optimize', { ...payload(), mode, budget, max_transfers: cap, minutes_overrides: minutesOverrides })); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  }

  function applySwap(out: number, candidate: Alternative) {
    const pick = squad.find(p => p.player_id === out)!;
    const nextSquad = squad.map(p => p.player_id === out ? {
      player_id: candidate.player.id, selling_price: candidate.player.price, estimated: true,
    } : p);
    const nextBank = bank + pick.selling_price - candidate.player.price;
    setSquad(nextSquad); setBank(nextBank);
    invalidate(); setNotice(`Added ${candidate.player.name}. Bank updated; suggestions recalculated for your edited squad.`);
    void analyze(nextSquad, nextBank);
  }

  function savePick(pick: Pick) {
    const old = squad.find(p => p.player_id === editing)!;
    const proposed = squad.map(p => p.player_id === editing ? pick : p);
    const player = byId.get(pick.player_id)!;
    if (pick.selling_price > player.price) { setError('Selling price cannot exceed market price.'); setEditing(undefined); return; }
    const counts = new Map<number, number>();
    proposed.forEach(p => { const id = byId.get(p.player_id)!.team_id; counts.set(id, (counts.get(id) || 0) + 1); });
    if ([...counts.values()].some(n => n > 3)) { setError('You can select at most 3 players from one club.'); setEditing(undefined); return; }
    setSquad(proposed); setEditing(undefined); invalidate();
    setNotice(old.player_id !== pick.player_id ? 'Squad corrected. Check your bank balance before optimizing.' : 'Selling price updated.');
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Touchline home"><span className="brand-mark">t<span>.</span></span><span>touchline<small>FPL SQUAD LAB</small></span></a>
      <div className="nav-label">WORKSPACE</div>
      <nav aria-label="Workspace">{([['squad', '◫', 'Your squad'], ['optimizer', '◎', 'Squad optimizer'], ['value', '↔', 'Player replacements']] as const).map(([id, icon, title]) =>
        <button key={id} className={`nav-item ${tab === id ? 'active' : ''}`} onClick={() => setTab(id)}><span aria-hidden="true">{icon}</span>{title}{tab === id && <i />}</button>)}</nav>
      
      <div className="data-status"><span className={`status-dot ${catalog?.stale || !catalog ? 'warning' : ''}`} /><div>{catalog ? catalog.stale ? 'Data needs a refresh' : 'Connected to BigQuery' : 'Connecting to data'}<small>{catalog ? `Projections · ${date(catalog.projections_updated_at)}` : 'Player evaluation pipeline'}</small></div></div>
    </aside>

    <div className="main-shell">
      <header className="topbar"><span>THE FPL WORKSPACE <span className="topbar-divider">/</span> {tab === 'squad' ? 'Your squad' : tab === 'value' ? 'Player replacements' : 'Squad optimizer'}</span>
        <a href="https://fantasy.premierleague.com/" target="_blank" rel="noreferrer">Open FPL ↗</a></header>
      <main>
        <section className="page-heading"><h1>FPL squad analyser</h1>
          <p>Review player projections, upcoming fixtures, and squad options within your budget.</p></section>

        <section className="import-bar" aria-labelledby="import-title"><div><h2 id="import-title">Import squad</h2><p>Enter your public FPL team ID.</p></div>
          <form onSubmit={importTeam}><label className="sr-only" htmlFor="team-id">FPL team ID</label><input id="team-id" type="text" inputMode="numeric" pattern="[1-9][0-9]*" maxLength={10} autoComplete="off" placeholder="Enter your FPL team ID" value={teamId} onChange={e => setTeamId(e.target.value.replace(/\D/g, ''))} required />
            <button className="button primary" disabled={!!busy || !catalog} type="submit">{busy === 'Importing squad' ? 'Importing…' : 'Import squad'} <span aria-hidden="true">↗</span></button></form>
        </section>
        <p className="import-help">Find your ID in your FPL Points page URL: /entry/<strong>123456</strong>/event/… · Imports the latest published deadline snapshot.</p>

        {error && <div className="banner error" role="alert"><span>{error}</span><button className="text-button" onClick={() => void loadCatalog()} disabled={!!busy}>Reload player data</button></div>}
        {notice && <div className="banner" role="status">{notice}</div>}
        {catalog?.stale && <div className="banner warning-banner">No successful data check in more than 12 hours. Results use the displayed data snapshot.</div>}
        {catalog?.last_checked_at && <p className="fine-print">Data checked {date(catalog.last_checked_at)} · Projections calculated {date(catalog.projections_updated_at)}</p>}
        {missing > 0 && <div className="banner warning-banner">{missing} players are missing from this catalog. Re-import your team.</div>}
        {busy && busy !== SEARCH_REPLACEMENTS && busy !== SEARCH_OPTIMIZER && <div className="loading" role="status"><span className="spinner" />{busy}…</div>}

        <section className="stats" aria-label="Squad summary">
          <div><span>YOUR SQUAD</span><strong>{team ? team.name : 'No squad imported'}<small>{team ? `GW ${team.source_gameweek} snapshot · ${squad.length} players · editable` : 'Enter a team ID above'}</small></strong></div>
          <div><span>MARKET VALUE</span><strong>{squad.length ? money(selected.reduce((s, p) => s + p.price, 0)) : '—'}<small>Current player prices</small></strong></div>
          <div><span>IN THE BANK</span><strong>{squad.length ? money(bank) : '—'}<small>Available for transfers</small></strong></div>
          <div><span>PLANNING HORIZON</span><strong className="green-text">{catalog?.projection_gameweeks?.length ?? 0} GWs<small>XI + captain points drive recommendations</small></strong></div>
        </section>

        <div className="content-tabs" role="tablist" aria-label="Squad tools">{([['squad', 'Your squad'], ['optimizer', 'Squad optimizer'], ['value', 'Player replacements']] as const).map(([id, title]) =>
          <button key={id} role="tab" id={`tab-${id}`} aria-controls={`panel-${id}`} aria-selected={tab === id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}>{title}{id === 'squad' && <span>{squad.length || '15'}</span>}</button>)}</div>

        <section role="tabpanel" aria-labelledby={`tab-${tab}`} id={`panel-${tab}`}>
          {tab === 'squad' && <>
            <div className="section-heading"><div><h2>Your squad</h2><p className="subtle">Player prices, individual points projections, and upcoming fixtures.</p></div><span className="pill">2 GK · 5 DEF · 5 MID · 3 FWD</span></div>
            {squad.length > 0 && <div className="bank-editor"><MoneyInput label="Money in the bank" value={bank} disabled={!!busy} onChange={n => { setBank(n); invalidate(); }} /><p>Correct this balance if you have made transfers since the deadline.</p></div>}
            {!squad.length ? <div className="empty-squad"><div className="pitch" aria-hidden="true"><div className="pitch-center" />{[1, 2, 3, 4].map(pos => <div className="pitch-row" key={pos}>{Array.from({ length: pos === 1 ? 2 : pos === 4 ? 3 : 5 }, (_, i) => <div key={i}><Shirt position={pos} muted /><span>—</span></div>)}</div>)}</div><div className="empty-message"><h2>No squad imported</h2><p>Enter a team ID to view its published squad, player projections, and fixtures. You can also optimize a new squad without importing a team.</p><button className="button secondary" onClick={() => { setMode('ideal'); setTab('optimizer'); }}>Build ideal squad <span aria-hidden="true">→</span></button></div></div> :
              [1, 2, 3, 4].map(pos => <div className="position-group" key={pos}><div className="position-title"><h3>{positions[pos]}</h3><span>{selected.filter(p => p.position === pos).length} PLAYERS · {money(selected.filter(p => p.position === pos).reduce((sum, p) => sum + p.price, 0))}</span></div><div className="player-grid">{selected.filter(p => p.position === pos).map(player => <PlayerCard key={player.id} player={player} pick={squad.find(p => p.player_id === player.id)} onEdit={!busy ? () => setEditing(player.id) : undefined} />)}</div></div>)}
          </>}

          {tab === 'value' && <>
            <div className="section-heading"><div><h2>Player replacements</h2><p className="subtle">Same-position swaps: points upgrades and budget savings, including affordable bank-funded moves.</p></div><button className="button primary" disabled={!!busy || squad.length !== 15 || !!missing || catalog?.projection_stale || !catalog?.projection_gameweeks?.length} onClick={() => void analyze()}>{busy === SEARCH_REPLACEMENTS ? <span className="button-busy"><span className="spinner" aria-hidden="true" />Finding…</span> : <>Find replacements <span aria-hidden="true">↗</span></>}</button></div>
            {!squad.length && <div className="empty-panel">Import your squad to find individual replacements.</div>}
            <MinutesAssumptions players={players} gameweeks={catalog?.projection_gameweeks ?? []} overrides={minutesOverrides}
              onChange={value => { setMinutesOverrides(value); invalidate(); }} disabled={!!busy} />
            {busy === SEARCH_REPLACEMENTS && <SearchLoading title={SEARCH_REPLACEMENTS} detail="Testing every affordable same-position swap against your weekly XIs and captains. This usually takes a few seconds." />}
            {busy !== SEARCH_REPLACEMENTS && squad.length > 0 && !alternatives && <div className="empty-panel">Select Find replacements to compare your best weekly XIs and captains before and after each swap.</div>}
            {busy !== SEARCH_REPLACEMENTS && alternatives && <><p className="fine-print">Baseline: {baselinePoints?.toFixed(1)} projected XI + captain points. Each suggestion is an independent swap. Applying one updates your squad and bank, then recalculates. Do not add gains from separate suggestions.</p>{alternatives.map(row => <article className="replacement-row" key={row.player_id}>
              <div className="replacement-current"><span className="eyebrow">{shorts[byId.get(row.player_id)!.position]} · CURRENT</span><PlayerDetails player={byId.get(row.player_id)!} heading /><p>{money(squad.find(p => p.player_id === row.player_id)!.selling_price)} selling price</p><FixtureStrip player={byId.get(row.player_id)!} /></div>
              <div className="replacement-options">{([['Points improvements', row.upgrades], ['Budget savings', row.savings_moves]] as const).map(([title,candidates]) => <section key={title} aria-label={title}><h3>{title}</h3>{candidates.length ? candidates.map(candidate => <div className="candidate" key={candidate.player.id}>
                <div><PlayerDetails player={candidate.player} /><span>{candidate.player.club} · {money(candidate.player.price)} · {candidate.price_label}</span><Availability player={candidate.player} />
                  <p className="fine-print">{candidate.planned_starts} planned starts · {projected(candidate.player)} individual xP</p><FixtureStrip player={candidate.player} />
                  <details><summary>Weekly impact</summary>{candidate.weekly_deltas.map(w => <p className="fine-print" key={w.gameweek}>GW {w.gameweek}: {gain(w.projected_gain)} XI + captain pts · single cover {w.single_cover_change >= 0 ? '+' : ''}{w.single_cover_change} · double cover {w.double_cover_change >= 0 ? '+' : ''}{w.double_cover_change}</p>)}</details>
                  {candidate.warnings.map(w => <p className="diagnostic-note" key={w}>{w}</p>)}</div>
                <div className="candidate-gain"><b>{gain(candidate.projected_gain)} projected pts</b><span>After swap: {candidate.projected_points.toFixed(1)}</span><span>{candidate.savings >= 0 ? `Save ${money(candidate.savings)}` : `Uses ${money(candidate.bank_used)} bank`}</span></div>
                <button className="button secondary" disabled={!!busy} onClick={() => applySwap(row.player_id, candidate)}>Apply locally</button>
              </div>) : <p className="subtle">No qualifying {title.toLowerCase()} within your budget and squad constraints.</p>}</section>)}</div>
            </article>)}</>}
          </>}

          {tab === 'optimizer' && <>
            <div className="section-heading"><div><h2>Squad optimizer</h2><p className="subtle">Choose a squad objective within budget, position, and club limits.</p></div><span className="pill">15 PLAYERS · MAX 3 PER CLUB</span></div>
            <details className="xp-explainer" open={explainerOpen}>
              <summary onClick={e => { e.preventDefault(); const open = !explainerOpen; setExplainerOpen(open); rememberExplainer(open); }}>How this works</summary>
              <section aria-labelledby="xp-explainer-title">
              <h3 id="xp-explainer-title">How expected points are worked out</h3>
              <p>Every player gets a points estimate for each of the next five gameweeks. Here is what goes into it:</p>
              <ol>
                <li><strong>Past matches</strong>This season's games, with the most recent five gameweeks counting double. Players with only a few games are blended with a typical player in the same position, so one lucky match doesn't skew them.</li>
                <li><strong>Will they play?</strong>How often they start and last 60 minutes, combined with FPL's injury and suspension news for the next gameweek.</li>
                <li><strong>How they score</strong>Points come from the quality of chances they get and create (expected goals and assists), not just goals already scored, plus clean sheets, saves, defensive work and bonus, minus cards and goals conceded.</li>
                <li><strong>Who they face</strong>Each match is adjusted for how strong the opponent is and whether it's home or away. Double gameweeks count both games; blank weeks score zero.</li>
              </ol>
              <p className="xp-explainer-note">The optimizer then picks the squad whose best starting XI and captain each week add up to the most points, within your budget and transfer limit. These are estimates, not guarantees.</p>
              </section>
            </details>
            <div className="optimizer-layout"><form className="optimizer-controls" onSubmit={runOptimizer}>
              <p className="control-note">Five-gameweek points plan (beta). Prioritises weekly XIs and captains, then cover, fewer moves and lower spend. Unavailable owned players default to zero minutes unless overridden.</p>
              {!catalog?.projection_gameweeks?.length && <p className="fine-print">Points planning requires a refreshed projection snapshot.</p>}
              {catalog?.projection_stale && <p className="diagnostic-note">The first projection deadline has passed. Refresh the dataset before planning.</p>}
              <div className="mode-toggle"><button type="button" aria-pressed={mode === 'transfers'} className={mode === 'transfers' ? 'chosen' : ''} onClick={() => { setMode('transfers'); setResult(undefined); }} disabled={!!busy}>Improve my squad</button><button type="button" aria-pressed={mode === 'ideal'} className={mode === 'ideal' ? 'chosen' : ''} onClick={() => { setMode('ideal'); setResult(undefined); }} disabled={!!busy}>Build ideal squad</button></div>
              {mode === 'transfers' ? <>
                <p>Optimize your current squad using up to the specified number of transfers.</p>
                <label className="field">Maximum transfers<input aria-label="Maximum transfers" type="number" min="0" max="15" step="1" required value={cap} disabled={!!busy} onChange={e => { setCap(e.target.valueAsNumber); setResult(undefined); }} /></label>
                <MoneyInput label="Money in the bank" value={bank} disabled={!!busy} onChange={n => { setBank(n); invalidate(); }} />
                <div className="control-note">Budget = bank + proceeds from outgoing players. Check estimated selling prices in Your squad.</div>
              </> : <><p>Select a new 15-player squad within your budget.</p><MoneyInput label="Squad budget" value={budget} disabled={!!busy} onChange={n => { setBudget(n); setResult(undefined); }} /></>}
              {<MinutesAssumptions players={players} gameweeks={catalog?.projection_gameweeks ?? []}
                overrides={minutesOverrides} onChange={value => { setMinutesOverrides(value); invalidate(); }} disabled={!!busy} />}
              <button className="button primary" disabled={!!busy || !catalog || (catalog.projection_stale || !catalog.projection_gameweeks?.length) || (mode === 'transfers' && (squad.length !== 15 || !!missing))} type="submit">{busy === SEARCH_OPTIMIZER ? <span className="button-busy"><span className="spinner" aria-hidden="true" />Optimizing…</span> : <>Optimize squad <span aria-hidden="true">↗</span></>}</button>
              {mode === 'transfers' && !squad.length && <p className="fine-print">Import a squad first, or switch to Build ideal squad.</p>}
              <div className="rules"><span>✓ Position quotas</span><span>✓ Up to 3 per club</span><span>✓ No duplicate players</span><span>✓ Within budget</span></div>
            </form><div className="optimizer-output" aria-live="polite">
              {busy === SEARCH_OPTIMIZER ? <SearchLoading title={SEARCH_OPTIMIZER} detail="Searching legal 15-player squads and weekly lineups within your budget. This can take up to about ten seconds." /> : !result ? <div className="optimizer-empty"><h3>No optimization result</h3><p>Set a budget or transfer limit, then select Optimize squad.</p><span className="fine-print">Experimental points guide weekly XIs and captaincy.</span></div> : result.players.length === 0 ? <div className="empty-panel"><h3>{result.status === 'INFEASIBLE' ? 'No feasible squad' : 'No result yet'}</h3><p>{result.message}</p></div> : <>
                <div className="result-summary">
                  <div className="result-header"><span className="eyebrow">{result.status === 'OPTIMAL' ? 'OPTIMAL SQUAD FOUND' : 'FEASIBLE SQUAD · OPTIMALITY NOT PROVEN'}</span><h3>{result.projected_points?.toFixed(1)} <small>projected XI + captain points</small></h3></div>
                  <PlanSummary result={result} />
                  {mode === 'transfers' && <div className="transfer-summary"><p><strong>OUT</strong> {result.outgoing.map(p => p.name).join(', ') || 'None'}</p><p><strong>IN</strong> {result.incoming.map(p => p.name).join(', ') || 'None'}</p></div>}
                </div>
                <ResultTabs view={resultView} onChange={setResultView} />
                <div className="result-panel" role="tabpanel" id="result-panel-lineup" aria-labelledby="result-tab-lineup" hidden={resultView !== 'lineup'}>
                  <WeeklyLineup result={result} active={planWeek} onSelect={setPlanWeek} />
                </div>
                <div className="result-panel" role="tabpanel" id="result-panel-rotation" aria-labelledby="result-tab-rotation" hidden={resultView !== 'rotation'}>
                  <RotationTable result={result} />
                </div>
                <div className="result-panel" role="tabpanel" id="result-panel-squad" aria-labelledby="result-tab-squad" hidden={resultView !== 'squad'}>
                  <div className="result-stats"><span>Remaining <b>{money(result.remaining_budget)}</b></span><span>Purchases <b>{money(result.purchase_cost)}</b></span>{mode === 'transfers' && <><span>Sales <b>{money(result.sale_proceeds)}</b></span><span>Transfers <b>{result.transfers}</b></span></>}</div>
                  {result.estimated_selling_prices && <p className="fine-print">Budget uses estimated selling prices. Confirm these in FPL before making transfers.</p>}
                  {result.diagnostics && <section className="squad-diagnostics" aria-label="Squad diagnostics">
                    <p className="fine-print">Optimality applies to the projected XI and captain objective. {result.diagnostics.methodology}</p>
                    <dl className="budget-allocation">{result.diagnostics.budget_by_position.map(row => <div key={row.position}><dt>{shorts[row.position]}</dt><dd>{money(row.market_value)}</dd></div>)}</dl>
                    <p className="fine-print">Club selections: {result.diagnostics.club_counts.map(row => `${result.players.find(p => p.team_id === row.team_id)?.club ?? row.team_id} ${row.players}`).join(' · ')}</p>
                    {result.diagnostics.warnings.map((warning, i) => <p className="diagnostic-note" key={`${warning.code}-${i}`}>{warning.message}</p>)}
                  </section>}
                  {result.players.map(p => <div className="result-player-entry" key={p.id}><div className="result-player"><span className="position-badge">{shorts[p.position]}</span><div><PlayerDetails player={p} /><small>{p.club} <Availability player={p} /></small></div><span>{money(p.price)}</span><b>{projected(p)} xP</b></div><FixtureStrip player={p} /></div>)}
                </div>
                <p className="fine-print">Projections: {date(result.projections_updated_at)}{result.source_gameweek ? ` · Imported GW ${result.source_gameweek}` : ''}. Suggestions do not make transfers in FPL.</p>
              </>}
            </div></div>
          </>}
        </section>
        <footer><div>FPL squad analyser</div><p>Experimental points estimates; review minutes and availability.<br />XI and captain returns drive the five-week plan.</p></footer>
      </main>
    </div>
    {editing !== undefined && squad.find(p => p.player_id === editing) && <Editor key={editing} pick={squad.find(p => p.player_id === editing)!} players={players} owned={owned} onClose={() => setEditing(undefined)} onSave={savePick} />}
  </div>;
}

createRoot(document.getElementById('root')!).render(<PlayerDetailsProvider><App /></PlayerDetailsProvider>);
