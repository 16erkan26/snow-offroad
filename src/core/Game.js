// Sistemleri kurar ve bağlar. Akış: girdi -> fizik (sabit adım) -> görünüm -> kamera -> çizim.
import * as THREE from 'three';
import { WORLD, PHYSICS, VEHICLE } from '../config.js';
import { Heightfield } from '../terrain/Heightfield.js';
import { TerrainMesh } from '../terrain/TerrainMesh.js';
import { SnowField } from '../physics/SnowField.js';
import { Colliders } from '../physics/Colliders.js';
import { PhysicsRunner, S } from '../physics/PhysicsRunner.js';
import { Environment } from '../world/Environment.js';
import { installFog, MOOD } from '../world/atmosphere.js';
import { trailFrame, trailOffset, routeLength } from '../world/path.js';
import { regionAt, REGION } from '../world/regions.js';
import { World } from '../world/World.js';
import { WorldView } from '../world/WorldView.js';
import { roadFrame } from '../world/roads.js';
import { loadTrip, saveTrip, loadView, saveView } from './Save.js';
import { LAYER, onlyMain } from './layers.js';
import { Weather } from '../world/Weather.js';
import { snowType } from '../world/noise.js';
import { FaunaView } from '../world/FaunaView.js';
import { SnowSpray } from '../world/SnowSpray.js';
import { Snowfall } from '../world/Snowfall.js';
import { SuvView } from '../vehicle/SuvView.js';
import { CameraRig } from '../camera/CameraRig.js';
import { Input } from '../input/Input.js';
import { Hud, km, showError } from '../ui/Hud.js';
import { Photo } from '../ui/Photo.js';
import { Journal } from '../ui/Journal.js';
import { Garage } from '../ui/Garage.js';
import { Living } from '../world/Living.js';
import { CabinState } from '../vehicle/CabinState.js';
import { WinchView, findAnchor } from '../vehicle/WinchView.js';
import { Quality } from './Quality.js';
import { SoundHost } from '../audio/SoundHost.js';
import { PostFX, hdrSupported } from './PostFX.js';

const _v = new THREE.Vector3();
const START = 26; // yolculuğun başladığı yer (m)

export class Game {
  constructor(canvas) {
    const params = new URLSearchParams(location.search);
    this.look = loadView();
    this.quality = new Quality(() => this.applyQuality(), params.get('q'), this.look.gfx);
    const hdr = hdrSupported();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !hdr, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.renderer.info.autoReset = false;
    this.post = hdr ? new PostFX(this.renderer) : null;
    installFog();
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 5200); this.camera.layers.enable(LAYER.MAIN);

    this.world = new World(WORLD.seed);
    this.colliders = new Colliders();
    this.view = new WorldView(this.scene, this.world, this.colliders, this.quality.mobile ? 0.7 : 1);
    this.ground = new Heightfield(this.world, { shade: (...a) => this.view.shade(...a) });
    this.horizon = new Heightfield(this.world, { cell: 8 });
    this.snowField = new SnowField(this.ground, { world: this.world, type: snowType });
    this.env = new Environment(this.scene, this.renderer, WORLD.seed);
    this.terrain = new TerrainMesh(this.ground, this.horizon, this.snowField);
    this.scene.add(this.terrain.group);
    this.snow = new Snowfall(this.scene); onlyMain(this.snow.points);
    this.weather = new Weather(Date.now() & 0xffff);
    this.fauna = new FaunaView(this.scene, this.world, this.colliders);
    this.spray = new SnowSpray(this.scene);
    this.living = new Living(this.scene, this.world, this.snowField, this.colliders, this.spray); this.winchView = new WinchView(this.scene);
    this.suv = new SuvView(this.scene, VEHICLE, this.env.envMap, hdr);
    this.physics = new PhysicsRunner(PHYSICS, VEHICLE, this.snowField, this.colliders);
    this.rig = new CameraRig(this.camera, this.snowField); this.rig.setFov(this.look.fov); this.rig.wide = this.rig.wideTarget;

    this.input = new Input(document);
    this.hud = new Hud(matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
    this.audio = new SoundHost();
    this.photo = new Photo(this);
    this.journal = new Journal(this, loadTrip());
    this.garage = new Garage(this); this.cabin = new CabinState(this.audio.settings.station); this.hornT = 0;
    this._screenFn = () => this._screen(); this._bind();

    const trip = loadTrip();
    this.placeOnRoad(trip ? trip.z : START, trip ? trip.dir : 1);
    this.hud.trip(trip && routeLength(trip.z));

    this.applyQuality();
    this.resize();
    this.last = 0;
    this.time = 0;
    this.tick(0, true);
    this.tick(0, true); // ikinci tur: kamera yerine oturdu, görünen modeller seçilir
  }

  _bind() {
    const $ = (id) => document.getElementById(id);
    const toggle = () => this.toggleCamera(), start = () => this.start(), reset = () => this.reset();
    this.input.on('camera', toggle);
    this.input.on('reset', reset);
    this.input.on('fov', () => { if (!this.playing || this.paused) return; const o = ['dar', 'normal', 'genis'], v = o[(o.indexOf(this.look.fov) + 1) % 3]; this.setView('fov', v); this.hud.toast(`Görüş açısı: ${{ dar: 'dar', normal: 'normal', genis: 'geniş' }[v]}`); });
    for (const id of ['gfx', 'fov']) { this.hud.choose(id, id === 'gfx' ? this.quality.mode : this.look.fov); $(id).addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.v; if (v) this.setView(id, v); }); }
    this.input.on('start', () => (this.photo.on || this.journal.isOpen || this.garage.on ? null : this.paused ? this.setPaused(false) : this.start()));
    this.input.on('pause', () => { if (this.garage.on) this.garage.close(); else if (this.photo.on) this.photo.close(); else if (this.journal.isOpen) this.journal.close(); else this.setPaused(!this.paused); });
    this.input.on('photo', () => (this.garage.on ? null : this.photo.on ? this.photo.close() : this.journal.isOpen || this.photo.open()));
    $('pause').addEventListener('click', () => this.setPaused(true));
    $('resume').addEventListener('click', () => this.setPaused(false));
    $('restart').addEventListener('click', () => this.restart());
    document.addEventListener('visibilitychange', () => document.hidden && this.setPaused(true));
    this.input.on('keyboard', () => this.hud.setTouch(false));
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.hud.setTouch(true); }, { capture: true });
    this.input.drag(this.renderer.domElement, (x, y) => this.rig.look(x, y), (on) => { this.rig.dragging = on; }, (x, y) => this._tap(x, y));
    [...$('keys').children].forEach((b, k) => b.addEventListener('click', () => this.press(k))); this.input.on('key', (k) => this.press(k)); this.input.on('horn', (on) => this.horn(on)); this.input.on('winch', () => this.winch()); $('winch').addEventListener('click', () => this.winch());
    const h = $('horn'); h.addEventListener('pointerdown', (e) => { e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch { /* önemsiz */ } this.horn(true); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) h.addEventListener(n, () => this.horn(false)); h.addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat) { this.horn(true); setTimeout(() => this.horn(false), 350); } });
    $('cam').addEventListener('click', (e) => { toggle(); e.currentTarget.blur(); });
    for (const id of ['sound', 'music']) { this.hud.pref(id, this.audio.settings[id]); $(id).addEventListener('click', () => this.hud.pref(id, this.audio.toggle(id))); }
    addEventListener('pointerdown', () => this.audio.poke(), { capture: true });
    $('fix').addEventListener('click', reset);
    $('go').addEventListener('click', start);
    $('fresh').addEventListener('click', () => { this.restart(); this.start(); });
    addEventListener('pagehide', () => this.save());
    const rs = () => this.resize();
    addEventListener('resize', rs);
    addEventListener('orientationchange', () => setTimeout(rs, 250));
    window.visualViewport?.addEventListener('resize', rs);
    // iPhone Safari: yakınlaştırma, kaydırma ve uzun basma menüsü oyunu bozmasın
    for (const n of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(n, (e) => { if (e.target.id !== 'shotImg') e.preventDefault(); }, { passive: false });
    document.addEventListener('touchmove', (e) => { if (!e.target.closest?.('#bookList, #zoom, #garageBody')) e.preventDefault(); }, { passive: false });
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this._contextLost(); });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => this._contextBack());
  }

  /** Ekran kartı bağlamı düştü (telefon arka planda belleği geri alabilir): yolculuk kaydedilir, ses susar, oyuncuya haber verilir. */
  _contextLost() {
    this.lost = true; this.setPaused(true);
    showError('Görüntü yeniden hazırlanıyor…');
    this.lostT = setTimeout(() => showError('Görüntü geri gelmedi. Yolculuğun kayıtlı: yenileyince kaldığın yerden devam edersin.', true), 5000);
  }
  /** Three.js doku ve geometrileri kendisi yükler; yalnızca ekran kartında üretilmiş yansıma haritasını yeniden çizmek gerekir. */
  _contextBack() {
    clearTimeout(this.lostT); showError('');
    this.suv.setEnv(this.env.reflect(this.renderer, true));
    this.lost = false; this.last = 0; this.dirty = true;
  }

  start() {
    if (this.playing) return;
    this.playing = true; this.garage.close();
    this.audio.start(); this.audio.ignite();
    this.crank = this.audio.settings.sound ? 1.15 : 0; // motor tutuşana kadar gaz işlemez
    this.input.enabled = true;
    this.rig.start();
    document.body.classList.remove('menu');
    document.activeElement?.blur?.();
  }

  /** Aracı yolun z noktasına, ilerleme yönüne (dir 1) ya da geriye (-1) bakacak biçimde koy. */
  placeOnRoad(z, dir = 1) {
    const f = trailFrame(z);
    this.place(f.x, z, f.heading + (dir < 0 ? Math.PI : 0));
  }
  place(x, z, heading) {
    this.view.focus(z);
    this.horizon.focus(x, z);
    this.physics.place(x, z, heading);
    this.safe = null; this.fallT = 0;
  }

  restart() {
    this.placeOnRoad(START);
    this.hud.lastRegion = null;
    this.rig.snap();
    this.setPaused(false);
    this.save();
    this.tick(0, true);
  }

  /** Günlükten seçilen yere git. */
  travel(z) {
    this.placeOnRoad(z); this.hud.lastRegion = null; this.rig.snap(); this.setPaused(false); this.save(); this.tick(0, true);
  }

  save() {
    if (!this.playing) return;
    const v = this.physics.vehicle, z = v.body.p.z;
    saveTrip(z, Math.cos(v.heading() - trailFrame(z).heading) < 0 ? -1 : 1);
  }

  setPaused(on) {
    if (!this.playing) return;
    this.paused = on; this.dirty = true;
    this.input.enabled = !on;
    if (on) this.input.releaseAll();
    this.hud.pause(on);
    if (on) this.audio.stop(); else this.audio.start();
    if (on) this.save();
  }

  /** Grafik modu (gfx) ya da görüş açısı (fov) seçimi; saklanır. */
  setView(id, value) {
    this.look[id] = value; saveView(this.look); this.hud.choose(id, value);
    if (id === 'gfx') this.quality.setMode(value); else this.rig.setFov(value);
    this.dirty = true;
  }

  toggleCamera() {
    if (!this.playing || this.paused) return;
    const m = this.rig.toggle(); if (m === 1 && !this.told) { this.told = true; this.hud.camera(m, 'Ekrandaki simgelere dokun'); } else this.hud.camera(m);
  }

  /** Araç içindeki düğmeler: 0 radyo, 1 silecek, 2 far, 3 ısıtma. */
  press(k) {
    if (!this.playing || this.paused) return;
    this.hud.toast(this.cabin.press(k)); this.audio.sound?.click(); if (k === 0) { this.audio.station(this.cabin.radio); this.hud.pref('music', this.audio.settings.music); } this.suv.live.next = 0;
  }
  /** Ekrana kısa dokunuş: kabindeyken en yakın düğme ya da direksiyon göbeği (korna). */
  _tap(x, y) {
    if (!this.playing || this.paused || this.rig.inside < 0.9) return;
    let best = -1, bd = 1; const at = (v, r, k) => { v.project(this.camera); if (v.z > 1) return; const d = Math.hypot((v.x * 0.5 + 0.5) * this.w - x, (0.5 - v.y * 0.5) * this.h - y) / r; if (d < bd) { bd = d; best = k; } };
    for (let k = 0; k < 4; k++) at(this.suv.live.keyAt(k, _v), 36, k); at(this.suv.steering.getWorldPosition(_v), 40, 4);
    if (best === 4) { this.horn(true); setTimeout(() => this.horn(false), 320); } else if (best >= 0) this.press(best);
  }
  horn(on) {
    on = on && this.playing && !this.paused; document.getElementById('horn').classList.toggle('on', !!on); this.audio.sound?.horn(on); if (on) this.hornT = 0.4;
  }
  /** Vinç: en uygun ağaca bağla ya da bırak. */
  winch() {
    if (!this.playing || this.paused) return; const v = this.physics.vehicle; if (v.winch) { v.winch = null; this.hud.toast('Vinç bırakıldı'); return; }
    const a = findAnchor(this.colliders, v, (x, z) => this.snowField.heightAt(x, z)); if (!a) { this.hud.toast('Yakında bağlanacak ağaç yok'); return; }
    v.winch = a; this.hud.toast(a.rear ? 'Vinç arkadaki ağaca bağlandı' : 'Vinç ağaca bağlandı');
  }
  /** Vinç düğmesi yalnızca işe yarayacağı zaman görünür. */
  _winchHint(dt, pos, v) {
    const w = this.physics.vehicle; if (this.pulled && !w.winch) this.hud.stuckT = 0; this.pulled = !!w.winch; if (w.winch) { this.hud.winch(true); return; }
    if ((this.winchT = (this.winchT || 0) - dt) > 0) return; this.winchT = 0.4;
    const off = Math.min(Math.abs(trailOffset(pos.x, pos.z)), Math.abs(this.world.sideOffset(pos.x, pos.z))) > 7, need = v < 1.2 && w.upY > 0.6 && (this.hud.stuckT > 1.2 || (off && this.snowField.depthAt(pos.x, pos.z) > 0.4));
    this.hud.winch(need && findAnchor(this.colliders, w, () => 0) ? false : null);
  }

  /** Aracı bulunduğu yerde tekerleklerinin üstüne koyar. */
  reset() {
    if (!this.playing || this.paused) return;
    const v = this.physics.vehicle, p = v.body.p, again = this.time - (this.resetT ?? -99) < 8;
    this.resetT = this.time;
    // Sıkıştıysa bir iki saniye önceki rahat konuma, olmazsa yola döner
    const s = this.hud.stuckT > 1 && this.safe?.slice(-2)[0];
    if (again || this._below()) this.backToRoad();
    else if (s) this.place(s.x, s.z, s.h);
    else this.place(p.x, p.z, v.heading());
    this.hud.stuckT = 0;
  }

  /** Aracı en yakın yol noktasına, geldiği yöne bakar biçimde koyar. */
  backToRoad() {
    const v = this.physics.vehicle; let z = v.body.p.z;
    const d = Math.cos(v.heading() - trailFrame(z).heading) < 0 ? -1 : 1, c = this.snowField.decks.find((q) => Math.abs(z - q.z) < q.half + 9);
    if (c) z = c.z - d * (c.half + 12); // köprünün başına
    this.placeOnRoad(z, d);
    this.rig.snap();
  }

  /** Köprüden aşağı, derin uçuruma mı düştü? */
  _below() { const p = this.physics.vehicle.body.p; return this.world.near(p.z).some((s) => s.kind === 'chasm' && p.y < s.base - 13); }

  applyQuality() {
    const t = this.quality.tier;
    this.env.setShadowSize(t.shadow);
    this.snow.setCount(t.snow);
    this.terrain.lodScale = t.lod;
    this.view.setDistance(t.trees);
    this.suv.mirrors.setQuality(t.mirror);
    this.resize(true);
  }

  resize(force) {
    // Telefonda sahne ana ekran çizgisinin altına da taşar: bazı uygulamalar orada boş şerit bırakıyor
    const ext = matchMedia('(pointer: coarse)').matches ? 44 : 0, w = window.innerWidth, h = window.innerHeight + ext, pr = this.quality.pixelRatio(w, h);
    if (!force && w === this.w && h === this.h && pr === this.pr) return;
    this.w = w; this.h = h; this.pr = pr; this.dirty = true;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false); document.documentElement.style.setProperty('--ext', `${ext}px`);
    this.post?.setSize(this.renderer.domElement.width, this.renderer.domElement.height, this.quality.tier.msaa, this.quality.tier.rays, this.quality.tier.ao);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Simülasyon + görünüm güncellemesi. Çizimden ayrı: testler doğrudan çağırabilir. */
  tick(dt, force) {
    this.time += dt;
    let c0 = this.input.read(); if (this.crank > 0) { this.crank -= dt; c0 = { steer: c0.steer, throttle: 0, brake: 0 }; }
    const st = this.physics.advance(dt, c0);
    this.physics.stampSnow();
    this._stream(st, dt);
    const px = this.h * this.pr;
    this.weather.update(dt); if (this.weather.alert) { this.weather.alert = false; if (this.playing) this.hud.toast('Tipi bastırıyor!', true); }
    this.suv.lamp = this.cabin.beam(MOOD.night.value, this.suv.barOn);
    this.snowField.setWeather(dt, this.weather, MOOD.night.value, this.world.coverAt(this.physics.vehicle.body.p.z, this.physics.vehicle.body.p.x)); this.terrain.uniforms.uCover.value = this.snowField.cover;
    this.suv.rpm = this.audio.sound?.rpm; this.suv.update(st, dt, this.rig.inside, px, this.camera.fov, (1 - this.world.coverAt(this.camera.position.z, this.camera.position.x)) * (0.55 + 0.35 * this.weather.snow + 0.1 * this.weather.storm), this._screenFn, this.rig.head, this.cabin, this.suv.lamp * MOOD.night.value * (0.035 + 0.16 * this.weather.snow + 0.2 * this.weather.storm));
    this.rig.update(dt, this.suv.root, st);
    const pos = this.suv.root.position, v = Math.abs(st[S.SPEED]), night = MOOD.night.value;
    this.terrain.setCar({
      pos, heading: this.physics.vehicle.heading(),
      bow: 0.08 + 0.13 * st[S.FRESH] * Math.min(1, v / 5), brake: (0.25 + this.suv.brake * 0.9) * (1 - 0.5 * night), lamp: this.suv.lamp,
      snow: Math.min(1, this.snowField.depthAt(pos.x, pos.z)) * (st[S.UP] > 0.6 ? 1 : 0),
    });
    this.view.setCut(this.camera, pos, this.photo?.on || this.rig.attached > 0.3 ? 0 : 1);
    this.view.update(dt, this.camera, px, this.env, this.terrain, pos, force, this.weather);
    const near = trailOffset(pos.x, pos.z), head = this.physics.vehicle.heading(); if (this.hornT > 0) this.hornT -= dt; this.fauna.sim.horn = this.hornT > 0;
    this.living.update(dt, pos, { night, storm: this.weather.storm, px, fov: this.camera.fov, horn: this.hornT > 0, off: near, v, dir: Math.cos(head - trailFrame(pos.z).heading) < 0 ? -1 : 1 }); this.view.extra = this.living.sim.on ? this.living.glow : null;
    this.cabin.update(dt, { night, storm: this.weather.storm, snowing: 0.4 + 0.6 * this.weather.snow }); this.winchView.update(this.physics.vehicle, this.suv.root); if (dt > 0) this._winchHint(dt, pos, v);
    this.snow.light(pos, _v.set(0, 0, 1).applyQuaternion(this.suv.root.quaternion), this.suv.lamp * night * 0.45, this.camera.position);
    this.fauna.update(dt, { x: pos.x, z: pos.z, h: this.physics.vehicle.heading(), v: st[S.SPEED] });
    this.terrain.update(this.camera, dt);
    this.env.update(this.camera, pos, dt);
    this.snow.update(dt, this.camera, px, this.rig.inside, this.world.coverAt(this.camera.position.z, this.camera.position.x), this.weather);
    this.spray.update(dt, st, this.suv.root, px, this.camera.fov, this.camera);
    this.audio.update(dt, st, () => this._hearing(pos, night));
    const c = this.input.controls;
    this.hud.update(st, dt, this.quality, c.throttle > 0.5 || c.brake > 0.5);
    this.hud.keys(this.rig.inside > 0.9, this.cabin); this.hud.edge(night, this.rig.inside);
    this.hud.place(pos.z, regionAt(pos.z), routeLength(pos.z), this.playing);
    if (this.playing && dt > 0) this.journal.update(dt, pos.z, v);
    if (this.playing && (this.saveT = (this.saveT || 0) + dt) > 5) { this.saveT = 0; this.save(); }
    // Uçuruma düştüyse kısa süre sonra köprü başına taşınır
    this.fallT = this._below() ? (this.fallT || 0) + dt : 0;
    if (this.fallT > 2.2) { this.fallT = 0; this.backToRoad(); }
    if (v > 3 && st[S.UP] > 0.9 && this.time - (this.safeT || 0) > 1) {
      this.safeT = this.time;
      this.safe = [...(this.safe || []), { x: pos.x, z: pos.z, h: this.physics.vehicle.heading() }].slice(-3);
    }
  }

  /** Sesin ihtiyaç duyduğu çevre bilgisi. */
  _hearing(pos, night) {
    const v = this.physics.vehicle, cam = this.camera.position; let fall = 999;
    for (const s of this.world.near(pos.z, 60)) if (s.kind === 'chasm') fall = Math.min(fall, Math.hypot(cam.x - s.x - s.lx * s.side * 55, cam.z - s.zz - s.lz * s.side * 55));
    const w = this.suv.live.t, wipe = w < (this._w ?? 0); this._w = w;
    return { inside: this.rig.inside > 0.5, night, depth: this.snowField.depthAt(pos.x, pos.z), deck: this.snowField.onWood(pos.x, pos.z), fall, impact: v.impact, bump: Math.abs(this.rig.head.ay), cover: this.world.coverAt(cam.z, cam.x), wipe, storm: this.weather.storm, flap: this.fauna.sim.flap, cry: this.living.cry, winch: v.winch ? 0.2 + (v.winch.F || 0) / 17000 : 0, plow: this.living.sim.on ? { d: this.living.sim.near ?? 200, v: this.living.sim.v, honk: this.living.sim.honk } : null };
  }

  /** Araçtaki yol ekranının bilgisi. */
  _screen() {
    const v = this.physics.vehicle, pos = v.body.p, heading = v.heading(), r = regionAt(pos.z), back = Math.cos(heading - trailFrame(pos.z).heading) < 0;
    return { pos, heading, name: r.name, route: km(routeLength(pos.z)), next: km(back ? pos.z - r.z0 : r.z0 + REGION - pos.z), ...this._side(r.road) };
  }

  /** Yan yolun ekrandaki çizgisi (bölge başına bir kez hesaplanır). */
  _side(R) {
    if (!R) return null; if (this._sr !== R) { this._sr = R; const road = []; for (let z = R.a; z <= R.b; z += 14) road.push([roadFrame(R, z).x, z]); this._sl = { road, goal: [roadFrame(R, R.at).x, R.at] }; }
    return this._sl;
  }

  /** Dünyayı aracın gittiği yöne doğru, kare bütçesiyle üret. */
  _stream(st, dt) {
    if (!dt) return;
    const p = this.physics.vehicle.body.p, k = 7, x = p.x + st[S.VEL] * k, z = p.z + st[S.VEL + 2] * k, until = performance.now() + WORLD.budget;
    // Sıra önemli: arazi karosu, içindeki ağaçların dip gölgesini dilimden okur
    if (this.ground.stream(p.x, p.z, x, z, until)) return;
    if (this.view.stream(p.z, until)) return;
    this.horizon.stream(p.x, p.z, x, z, until);
  }

  draw() {
    this.renderer.info.reset();
    if (this.env.stale) this.suv.setEnv(this.env.reflect(this.renderer));
    if (this.rig.inside > 0.86 && !this.photo.on) this.suv.mirrors.render({ renderer: this.renderer, scene: this.scene, camera: this.camera, terrain: this.terrain, view: this.view, spray: this.spray, root: this.suv.root, lean: this.rig.lean });
    if (this.post) this.post.render(this.scene, this.camera); else this.renderer.render(this.scene, this.camera);
  }

  run() {
    const loop = (now) => {
      requestAnimationFrame(loop);
      if (this.lost || document.hidden) { this.last = 0; return; }
      const real = this.last ? (now - this.last) / 1000 : 1 / 60;
      this.last = now;
      // Duraklatılınca görüntü değişmez: pil ve ısı için yalnızca gerekince (ve güvence olarak saniyede bir) çizilir
      if (this.paused && !this.photo.on && !this.garage.on) { if (!this.dirty && now - this.drawn < 1000) return; } else this.quality.frame(real);
      if (!this.paused) this.tick(Math.min(real, 0.1)); else if (this.photo.on || this.garage.on) this.tick(0);
      this.draw(); this.drawn = now; this.dirty = false;
      if (this.journal.want != null) this.journal.snap(this.renderer.domElement);
    };
    requestAnimationFrame(loop);
  }
}
