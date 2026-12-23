import { GarageView, SHOWROOM_VEHICLES, CameraPreset } from '../garage';
import { PAINT_SWATCHES, LIGHT_SWATCHES, PaintFinish, WheelStyle } from './VehicleCustomization';

type TabName = 'cars' | 'upgrades' | 'customize' | 'collection';

export interface GarageUIController {
  open: () => void;
  getSelectedRaceCarId: () => number;
  getSelectedColor: () => string;
}

export function initGarageUI(
  garage: GarageView,
  callbacks: { onBack: () => void; onTestDrive: (raceCarId: number, color: string) => void; onExportGLB: () => void }
): GarageUIController {
  const $ = (id: string) => document.getElementById(id)!;

  let activeTab: TabName = 'cars';
  let selectedId = 0;
  let credits = 12500;
  const unlockedIds = new Set<number>(SHOWROOM_VEHICLES.filter(v => v.unlocked).map(v => v.id));
  const upgradeLevels: Record<number, { topSpeed: number; acceleration: number; handling: number; durability: number; boost: number }> = {};
  let headlightsOn = true;
  let brakesOn = false;
  let autoRotate = true;
  let wheelSpin = false;

  const getUp = (id: number) => (upgradeLevels[id] ??= { topSpeed: 0, acceleration: 0, handling: 0, durability: 0, boost: 0 });
  const effStat = (base: number, lvl: number) => Math.min(100, base + lvl * 4);

  function renderHeader() {
    $('pg-credits').textContent = credits.toLocaleString();
    document.querySelectorAll<HTMLButtonElement>('#pg-tabs button').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    });
  }

  function renderLeftInfo() {
    const v = SHOWROOM_VEHICLES[selectedId]!;
    const up = getUp(v.id);
    const unlocked = unlockedIds.has(v.id);
    // Apply per-car signature accent tint across Garage UI + turntable LED ring
    const accent = v.accentColor || v.defaultColor;
    $('scr-cars').style.setProperty('--car-accent', accent);
    const curCust = garage.getCustomization();
    curCust.underglowColor = accent;
    garage.applyCustomization(curCust);

    $('pg-code').textContent = v.code;
    $('pg-rarity').textContent = v.rarity;
    $('pg-rarity').className = `pg-rarity r-${v.rarity.toLowerCase()}`;
    $('pg-name').textContent = v.name;
    $('pg-cat').textContent = v.category;
    $('pg-desc').textContent = v.description;
    $('pg-lock-state').textContent = unlocked ? 'OWNED' : `LOCKED • ${v.price.toLocaleString()} CR`;
    $('pg-lock-state').className = unlocked ? 'pg-owned' : 'pg-locked';

    const stats: [string, string, number][] = [
      ['topSpeed', 'TOP SPEED', effStat(v.stats.topSpeed, up.topSpeed)],
      ['acceleration', 'ACCELERATION', effStat(v.stats.acceleration, up.acceleration)],
      ['handling', 'HANDLING', effStat(v.stats.handling, up.handling)],
      ['durability', 'DURABILITY', effStat(v.stats.durability, up.durability)],
      ['boost', 'BOOST', effStat(v.stats.boost, up.boost)],
    ];
    $('pg-stats').innerHTML = stats.map(([, label, val]) => `
      <div class="pg-stat">
        <div class="pg-stat-top"><span>${label}</span><b>${val}</b></div>
        <div class="pg-bar"><i style="width:${val}%"></i></div>
      </div>
    `).join('');

    const selectBtn = $('pg-btn-select') as HTMLButtonElement;
    if (unlocked) {
      selectBtn.textContent = 'SELECT VEHICLE';
      selectBtn.className = 'pg-act primary';
    } else {
      selectBtn.textContent = `UNLOCK • ${v.price.toLocaleString()} CR`;
      selectBtn.className = 'pg-act gold';
    }
  }

  function renderCarousel() {
    const el = $('pg-carousel');
    el.innerHTML = '';
    for (const v of SHOWROOM_VEHICLES) {
      const unlocked = unlockedIds.has(v.id);
      const card = document.createElement('button');
      card.className = `pg-card ${selectedId === v.id ? 'selected' : ''} ${unlocked ? '' : 'locked'}`;
      card.innerHTML = `
        <div class="pg-thumb">
          <img src="./cars/car-${v.id}.jpg" alt="${v.name}" loading="lazy" />
          <span class="pg-thumb-code">${v.code.replace('CAR ', '#')}</span>
          ${unlocked ? '' : '<span class="pg-thumb-lock">🔒</span>'}
        </div>
        <div class="pg-card-meta">
          <b>${v.name}</b>
          <small>${v.category}</small>
        </div>
      `;
      card.onclick = () => selectVehicle(v.id);
      el.appendChild(card);
    }
  }

  function renderSideDrawer() {
    const body = $('pg-drawer');
    if (activeTab === 'cars') {
      body.classList.add('hidden');
      return;
    }
    body.classList.remove('hidden');
    const v = SHOWROOM_VEHICLES[selectedId]!;
    const c = garage.getCustomization();

    if (activeTab === 'customize') {
      body.innerHTML = `
        <h4>CUSTOMIZE • ${v.name}</h4>
        <div class="pg-sec"><span>Paint Color</span>
          <div class="pg-swatches">${PAINT_SWATCHES.map(hex => `<button data-pcol="${hex}" class="pg-sw ${c.color.toLowerCase() === hex.toLowerCase() ? 'active' : ''}" style="background:${hex}"></button>`).join('')}</div>
        </div>
        <div class="pg-sec"><span>Paint Finish</span>
          <div class="pg-pills">${(['metallic', 'gloss', 'matte', 'pearl'] as PaintFinish[]).map(f => `<button data-fin="${f}" class="${c.finish === f ? 'active' : ''}">${f}</button>`).join('')}</div>
        </div>
        <div class="pg-sec"><span>Wheel Style</span>
          <div class="pg-pills">${(['multis', 'turbine', 'fivespoke'] as WheelStyle[]).map(ws => `<button data-ws="${ws}" class="${c.wheelStyle === ws ? 'active' : ''}">${ws === 'multis' ? 'Multi-Spoke' : ws === 'fivespoke' ? '5-Spoke' : 'Turbine'}</button>`).join('')}</div>
        </div>
        <div class="pg-sec"><span>Wheel Finish</span>
          <div class="pg-pills">${(['dark', 'silver', 'bronze'] as const).map(wf => `<button data-wf="${wf}" class="${c.wheelFinish === wf ? 'active' : ''}">${wf}</button>`).join('')}</div>
        </div>
        <div class="pg-sec"><span>Spoiler</span>
          <div class="pg-pills">${(['stock', 'gtwing', 'none'] as const).map(sp => `<button data-sp="${sp}" class="${c.spoiler === sp ? 'active' : ''}">${sp === 'gtwing' ? 'GT Wing' : sp}</button>`).join('')}</div>
        </div>
        <div class="pg-sec"><span>Headlight / Underglow</span>
          <div class="pg-swatches">${LIGHT_SWATCHES.map(hex => `<button data-lcol="${hex}" class="pg-sw ${c.underglowColor.toLowerCase() === hex.toLowerCase() ? 'active' : ''}" style="background:${hex}"></button>`).join('')}</div>
        </div>
        <div class="pg-sec"><span>Decals</span>
          <div class="pg-pills">
            <button data-dec="stripes" class="${c.decal !== 'none' ? 'active' : ''}">Racing Stripes</button>
            <button data-dec="none" class="${c.decal === 'none' ? 'active' : ''}">Clean</button>
          </div>
        </div>
      `;
      body.querySelectorAll<HTMLButtonElement>('[data-pcol]').forEach(b => b.onclick = () => { const n = garage.getCustomization(); n.color = b.dataset.pcol!; garage.applyCustomization(n); renderSideDrawer(); });
      body.querySelectorAll<HTMLButtonElement>('[data-fin]').forEach(b => b.onclick = () => { const n = garage.getCustomization(); n.finish = b.dataset.fin as PaintFinish; garage.applyCustomization(n); renderSideDrawer(); });
      body.querySelectorAll<HTMLButtonElement>('[data-ws]').forEach(b => b.onclick = () => { const n = garage.getCustomization(); n.wheelStyle = b.dataset.ws as WheelStyle; garage.applyCustomization(n); renderSideDrawer(); });
      body.querySelectorAll<HTMLButtonElement>('[data-wf]').forEach(b => b.onclick = () => { const n = garage.getCustomization(); n.wheelFinish = b.dataset.wf as 'dark' | 'silver' | 'bronze'; garage.applyCustomization(n); renderSideDrawer(); });
      body.querySelectorAll<HTMLButtonElement>('[data-sp]').forEach(b => b.onclick = () => { const n = garage.getCustomization(); n.spoiler = b.dataset.sp as 'stock' | 'gtwing' | 'none'; garage.applyCustomization(n); renderSideDrawer(); });
      body.querySelectorAll<HTMLButtonElement>('[data-lcol]').forEach(b => b.onclick = () => { const n = garage.getCustomization(); n.underglowColor = b.dataset.lcol!; n.headlightColor = b.dataset.lcol!; garage.applyCustomization(n); renderSideDrawer(); });
      body.querySelectorAll<HTMLButtonElement>('[data-dec]').forEach(b => b.onclick = () => { const n = garage.getCustomization(); n.decal = b.dataset.dec as 'stripes' | 'none'; garage.applyCustomization(n); renderSideDrawer(); });
    } else if (activeTab === 'upgrades') {
      const up = getUp(v.id);
      const rows: [keyof typeof up, string][] = [
        ['topSpeed', 'TOP SPEED'], ['acceleration', 'ACCELERATION'], ['handling', 'HANDLING'],
        ['durability', 'DURABILITY'], ['boost', 'BOOST'],
      ];
      body.innerHTML = `
        <h4>UPGRADES • ${v.name}</h4>
        ${rows.map(([key, label]) => {
          const lvl = up[key];
          const cost = 500 + lvl * 450;
          const maxed = lvl >= 5;
          return `
            <div class="pg-up-row">
              <div><b>${label}</b><small>Lv. ${lvl}/5</small></div>
              <button data-up="${key}" ${maxed || credits < cost ? 'disabled' : ''}>${maxed ? 'MAX' : `${cost} CR`}</button>
            </div>
          `;
        }).join('')}
      `;
      body.querySelectorAll<HTMLButtonElement>('[data-up]').forEach(b => b.onclick = () => {
        const key = b.dataset.up as keyof typeof up;
        const cost = 500 + up[key] * 450;
        if (up[key] < 5 && credits >= cost) {
          credits -= cost;
          up[key]++;
          renderHeader();
          renderLeftInfo();
          renderSideDrawer();
        }
      });
    } else if (activeTab === 'collection') {
      body.innerHTML = `
        <h4>COLLECTION (${unlockedIds.size}/${SHOWROOM_VEHICLES.length})</h4>
        <div class="pg-col-grid">
          ${SHOWROOM_VEHICLES.map(item => `
            <button class="pg-col-item ${item.id === selectedId ? 'active' : ''}" data-pick="${item.id}">
              <span style="background:${item.defaultColor}"></span>
              <div><b>${item.name}</b><small>${unlockedIds.has(item.id) ? item.rarity : 'LOCKED'}</small></div>
            </button>
          `).join('')}
        </div>
      `;
      body.querySelectorAll<HTMLButtonElement>('[data-pick]').forEach(b => b.onclick = () => {
        selectVehicle(Number(b.dataset.pick));
      });
    }
  }

  function selectVehicle(id: number) {
    selectedId = id;
    garage.selectShowroomCar(id);
    garage.setCameraPreset('hero');
    renderHeader();
    renderLeftInfo();
    renderCarousel();
    renderSideDrawer();
  }

  // Bind navigation & actions
  document.querySelectorAll<HTMLButtonElement>('#pg-tabs button').forEach(b => {
    b.onclick = () => {
      activeTab = b.dataset.tab as TabName;
      renderHeader();
      renderSideDrawer();
    };
  });
  $('pg-btn-back').onclick = callbacks.onBack;
  $('pg-btn-glb').onclick = callbacks.onExportGLB;
  $('pg-btn-select').onclick = () => {
    const v = SHOWROOM_VEHICLES[selectedId]!;
    if (!unlockedIds.has(v.id)) {
      if (credits >= v.price) {
        credits -= v.price;
        unlockedIds.add(v.id);
        renderHeader();
        renderLeftInfo();
        renderCarousel();
      }
      return;
    }
    callbacks.onTestDrive(v.raceCarId, garage.getCustomization().color);
  };
  $('pg-btn-customize').onclick = () => { activeTab = 'customize'; renderHeader(); renderSideDrawer(); };
  $('pg-btn-upgrade').onclick = () => { activeTab = 'upgrades'; renderHeader(); renderSideDrawer(); };
  $('pg-btn-drive').onclick = () => {
    const v = SHOWROOM_VEHICLES[selectedId]!;
    callbacks.onTestDrive(v.raceCarId, garage.getCustomization().color);
  };

  // Inspection controls & cameras
  $('pg-tog-rot').onclick = () => { autoRotate = !autoRotate; garage.setAutoRotate(autoRotate); $('pg-tog-rot').classList.toggle('active', autoRotate); };
  $('pg-tog-hl').onclick = () => { headlightsOn = !headlightsOn; garage.setLights(headlightsOn, brakesOn); $('pg-tog-hl').classList.toggle('active', headlightsOn); };
  $('pg-tog-br').onclick = () => { brakesOn = !brakesOn; garage.setLights(headlightsOn, brakesOn); $('pg-tog-br').classList.toggle('active', brakesOn); };
  $('pg-tog-wh').onclick = () => { wheelSpin = !wheelSpin; garage.setWheelSpin(wheelSpin); $('pg-tog-wh').classList.toggle('active', wheelSpin); };
  document.querySelectorAll<HTMLButtonElement>('#pg-cams button').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('#pg-cams button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      garage.setCameraPreset(b.dataset.cam as CameraPreset);
    };
  });

  // Smooth mouse wheel zoom on Garage screen
  $('scr-cars').addEventListener('wheel', (e) => {
    if ((e.target as HTMLElement)?.closest('#pg-carousel, #pg-drawer')) return;
    garage.zoom(e.deltaY);
  }, { passive: true });

  return {
    open() {
      activeTab = 'cars';
      selectVehicle(selectedId);
    },
    getSelectedRaceCarId: () => SHOWROOM_VEHICLES[selectedId]!.raceCarId,
    getSelectedColor: () => garage.getCustomization().color,
  };
}
