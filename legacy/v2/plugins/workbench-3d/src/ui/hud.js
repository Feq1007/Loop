/**
 * Warm Editorial Atelier HUD Controller
 * Manages Room Focus Dock, Smart Home Light & Device Drawer, Vault Keypad Modal,
 * High-Poly Topology/Reuse Inspector (w/ Clay & Wireframe Debug View), & WorkPlatform Data Bridge.
 */

import * as THREE from 'three/webgpu';
import { BACK_EXTERIOR_CAMERA, INTERIOR_DOORS, OVERVIEW_CAMERA, ROOMS, ROOM_LIGHTS } from '../config/rooms.js';
import { WEATHER_PRESETS } from '../engine/weather.js';

export function createHudController({ engine, mats, registry, lighting, interaction, architecture, roomsCtrl, weather, audio, isEmbedded }) {
  const $ = (id) => document.getElementById(id);

  let activeRoomId = null;
  let backCutaway = false;
  let privacyDemoMode = true; // Safe default: masks personal ledger values until user enables live mode
  let wpBootstrap = null;
  let debugViewMode = 'pbr';
  const savedMaterials = new Map();

  // Toast helper
  let toastTimer = null;
  function showToast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }

  // Backend & quick triangle badges
  const dot = $('backend-dot');
  if (dot) dot.classList.add(engine.isWebGPU ? 'webgpu' : 'webgl2');
  const badge = $('backend-badge');
  if (badge) badge.textContent = engine.backendLabel;

  // Fetch WorkPlatform bootstrap data quietly (falls back cleanly when offline/standalone)
  async function loadBootstrapData() {
    try {
      const res = await fetch('/api/bootstrap');
      if (res.ok) wpBootstrap = await res.json();
    } catch {
      wpBootstrap = null;
    }
  }
  loadBootstrapData();

  function getLiveStatsBanner() {
    if (privacyDemoMode || !wpBootstrap) {
      return 'DEMO MODE · WebGPU TSL · All 11 Spaces Active';
    }
    const tasks = wpBootstrap.tasks?.length ?? 0;
    const inProg = (wpBootstrap.tasks || []).filter((t) => t.status === 'in_progress').length;
    const tools = wpBootstrap.toolsCount ?? 0;
    return `LIVE WP · Tasks ${tasks} (${inProg} active) · Tools ${tools}`;
  }

  function getKlineHeaderLabel() {
    if (privacyDemoMode || !wpBootstrap) {
      return 'PORTFOLIO · DEMO ALPHA INDEX';
    }
    const done = (wpBootstrap.tasks || []).filter((t) => t.status === 'done').length;
    const total = wpBootstrap.tasks?.length || 1;
    return `WORKPLATFORM LIVE · CLOSURE ${Math.round((done / total) * 100)}%`;
  }

  function syncBoardLiveData() {
    if (!roomsCtrl.growth?.updateBoardStats) return;
    if (privacyDemoMode || !wpBootstrap) {
      roomsCtrl.growth.updateBoardStats('WEEKLY COMPLETION · 86% DEMO STREAK');
    } else {
      const total = wpBootstrap.tasks?.length || 0;
      const done = (wpBootstrap.tasks || []).filter((t) => t.status === 'done').length;
      const inProg = (wpBootstrap.tasks || []).filter((t) => t.status === 'in_progress').length;
      roomsCtrl.growth.updateBoardStats(`WP LIVE · TOTAL ${total} · ACTIVE ${inProg} · DONE ${done}`);
    }
  }

  // ==================== ROOM DOCK & ROOM FOCUS CARD ====================
  function renderRoomDock() {
    const dock = $('room-dock');
    if (!dock) return;
    const items = [
      { id: '__overview__', icon: '🏛️', label: '全景' },
      ...ROOMS.map((r) => ({ id: r.id, icon: r.icon, label: r.shortName })),
      { id: '__back__', icon: '🔄', label: '360° 背面' }
    ];

    dock.innerHTML = items.map((it) => `
      <button class="room-chip ${activeRoomId === it.id ? 'active' : ''}" data-room="${it.id}">
        <span>${it.icon}</span>
        <span>${it.label}</span>
      </button>
    `).join('');

    dock.querySelectorAll('.room-chip').forEach((btn) => {
      btn.addEventListener('click', () => focusRoom(btn.dataset.room));
    });
  }

  function focusRoom(roomId) {
    activeRoomId = roomId;
    renderRoomDock();
    const card = $('room-card');

    if (roomId === '__overview__' || !roomId) {
      interaction.flyTo(OVERVIEW_CAMERA.position, OVERVIEW_CAMERA.target, 0.9);
      if (card) card.hidden = true;
      return;
    }
    if (roomId === '__back__') {
      interaction.flyTo(BACK_EXTERIOR_CAMERA.position, BACK_EXTERIOR_CAMERA.target, 1.05);
      if (card) card.hidden = true;
      showToast('已切换至 360° 建筑背面外立面视角，可按「背面透视」透看内部');
      return;
    }

    const room = ROOMS.find((r) => r.id === roomId);
    if (!room) return;
    interaction.flyTo(room.camera.position, room.camera.target, 0.92);
    renderRoomCard(room);
  }

  function renderRoomCard(room) {
    const card = $('room-card');
    if (!card || !room) return;
    card.hidden = false;
    $('rc-floor').textContent = `${room.floor} · 完整高模可交互空间`;
    $('rc-title').textContent = `${room.icon} ${room.name}`;
    $('rc-desc').textContent = room.description;

    // Metrics (privacy-safe demo vs live WorkPlatform data)
    const metrics = [];
    if (!privacyDemoMode && wpBootstrap) {
      if (room.wpCategory === '08_财富记录') {
        const net = wpBootstrap.wealthSummary?.netWorth ?? wpBootstrap.wealthSummary?.totalBalance;
        metrics.push(net !== undefined ? `净资产摘要：已接入` : `账本模块已联通`);
      } else if (room.wpCategory === '__TOOLS__') {
        metrics.push(`本地工具库：${wpBootstrap.toolsCount || 0} 项`);
      } else if (room.wpCategory && !room.wpCategory.startsWith('__')) {
        const cnt = (wpBootstrap.tasks || []).filter((t) => t.category === room.wpCategory).length;
        metrics.push(`关联任务：${cnt} 项`);
      }
    } else {
      metrics.push(`隐私保护：演示脱敏数据`);
    }
    for (const h of room.highlightAssets.slice(0, 3)) {
      metrics.push(h);
    }
    $('rc-metrics').innerHTML = metrics.map((m) => `<span class="metric-tag">${m}</span>`).join('');

    const actions = [];
    if (room.id === 'vault') actions.push(`<button class="pill-btn pill-primary" id="rc-act-vault">🔐 密码锁/开保险箱</button>`);
    else if (room.id === 'garage') actions.push(`<button class="pill-btn pill-primary" id="rc-act-car">💡 开关电车车灯</button>`);
    else if (room.id === 'dev') actions.push(`<button class="pill-btn pill-primary" id="rc-act-robot">🤖 让机器人挥手</button>`);
    else if (room.id === 'workshop') actions.push(`<button class="pill-btn pill-primary" id="rc-act-printer">🖨️ 启停 3D 打印机</button>`);
    else if (room.id === 'living') actions.push(`<button class="pill-btn pill-primary" id="rc-act-coffee">☕ 咖啡机萃取</button><button class="pill-btn" id="rc-act-tang">🐈 撸三花“糖糖”</button>`);
    else if (room.id === 'gym') actions.push(`<button class="pill-btn pill-primary" id="rc-act-treadmill">🏃 切跑步机速度</button>`);
    else if (room.id === 'library') actions.push(`<button class="pill-btn pill-primary" id="rc-act-kline">📈 切金融大屏行情</button>`);
    else if (room.id === 'growth') actions.push(`<button class="pill-btn pill-primary" id="rc-act-blinds">🪟 调百叶窗角度</button><button class="pill-btn" id="rc-act-qiqi">🐱 撸美短“七七”</button>`);
    else if (room.id === 'studio') actions.push(`<button class="pill-btn pill-primary" id="rc-act-cam">🎥 摄影机 REC 摇镜</button>`);
    else if (room.id === 'terrace-right') actions.push(`<button class="pill-btn pill-primary" id="rc-act-scope">🔭 切望远镜仰角</button>`);
    else if (room.id === 'garden') actions.push(`<button class="pill-btn pill-primary" id="rc-act-fountain">⛲ 开关叠水喷泉</button><button class="pill-btn" id="rc-act-firepit">🔥 点熄后院篝火</button><button class="pill-btn" id="rc-act-weather">🌦️ 切换天气</button>`);
    actions.push(`<button class="pill-btn" id="rc-act-wp">↗ 进入「${room.wpLabel}」</button>`);
    $('rc-actions').innerHTML = actions.join('');

    $('rc-act-vault')?.addEventListener('click', () => openVaultModal());
    $('rc-act-car')?.addEventListener('click', () => {
      const on = roomsCtrl.garage.toggleHeadlights();
      renderDeviceControls();
      showToast(on ? '电车矩阵大灯已点亮' : '电车车灯已关闭');
    });
    $('rc-act-robot')?.addEventListener('click', () => {
      roomsCtrl.dev.triggerRobotGreeting();
      showToast('AI 伴侣机器人向你挥手致意！(•‿•)');
    });
    $('rc-act-printer')?.addEventListener('click', () => {
      const on = roomsCtrl.workshop.togglePrinter();
      renderDeviceControls();
      showToast(on ? 'CoreXY 3D 打印机已启动打印' : '3D 打印机已暂停');
    });
    $('rc-act-coffee')?.addEventListener('click', () => {
      const on = roomsCtrl.living.toggleCoffee();
      renderDeviceControls();
      showToast(on ? '意式咖啡机开始萃取热蒸汽 ☕' : '咖啡机已暂停');
    });
    $('rc-act-tang')?.addEventListener('click', () => {
      roomsCtrl.characters.petTangtang();
      showToast('三花“糖糖”舒服地发出呼噜声~ (=^-ω-^=)');
    });
    $('rc-act-treadmill')?.addEventListener('click', () => {
      const m = roomsCtrl.gym.cycleTreadmill();
      renderDeviceControls();
      showToast(['跑步机已停止', '跑步机：慢跑 7.8 km/h', '跑步机：冲刺 12.4 km/h'][m]);
    });
    $('rc-act-kline')?.addEventListener('click', () => {
      const m = roomsCtrl.library.cycleKlineMode();
      renderDeviceControls();
      showToast(`金融大屏切换为：${{ bull: '牛市拉升', range: '震荡筑底', bear: '回调风控' }[m]}`);
    });
    $('rc-act-blinds')?.addEventListener('click', () => {
      const m = roomsCtrl.growth.cycleBlinds();
      renderDeviceControls();
      showToast(['百叶窗全开', '百叶窗 45° 柔光', '百叶窗闭合'][m]);
    });
    $('rc-act-qiqi')?.addEventListener('click', () => {
      roomsCtrl.characters.petQiqi();
      showToast('美短“七七”翘起尾巴蹭了蹭你！(=^･ω･^=)');
    });
    $('rc-act-cam')?.addEventListener('click', () => {
      const rec = roomsCtrl.studioTerrace.toggleCameraRec();
      renderDeviceControls();
      showToast(rec ? '电影摄影机开始 REC 摇镜录制' : '摄影机已暂停');
    });
    $('rc-act-scope')?.addEventListener('click', () => {
      const z = roomsCtrl.studioTerrace.toggleTelescopeAngle();
      renderDeviceControls();
      showToast(z ? '望远镜已转向深空观星仰角' : '望远镜已切回地平远眺角');
    });
    $('rc-act-fountain')?.addEventListener('click', () => {
      roomsCtrl.garden?.toggleFountain();
      renderDeviceControls();
    });
    $('rc-act-firepit')?.addEventListener('click', () => {
      roomsCtrl.garden?.toggleFirepit();
      renderDeviceControls();
    });
    $('rc-act-weather')?.addEventListener('click', () => {
      if (!weather) return;
      const mode = weather.cycleWeather();
      syncWeatherUI();
      const wp = WEATHER_PRESETS[mode];
      showToast(`天气系统已切换：${wp.icon} ${wp.label}`);
    });
    $('rc-act-wp')?.addEventListener('click', () => {
      if (isEmbedded && window.parent !== window) {
        window.parent.postMessage({
          source: 'workbench-3d',
          type: 'navigate',
          categoryDir: room.wpCategory,
          label: room.wpLabel
        }, '*');
      } else {
        window.open('/', '_blank');
      }
    });
  }

  $('rc-close')?.addEventListener('click', () => {
    $('room-card').hidden = true;
  });

  // ==================== SMART HOME DEVICE & LIGHTING DRAWER ====================
  function renderAvatarControls() {
    const el = $('avatar-controls');
    if (!el) return;
    const st = roomsCtrl.characters.state.avatarStation;
    const opts = [
      ['dev', '3F 开发'], ['library', '2F 书房'], ['workshop', '1F 工坊'],
      ['gym', '2F 健身'], ['living', '1F 客厅'], ['hidden', '隐藏空景']
    ];
    el.innerHTML = `
      <div class="seg-group" style="grid-template-columns:repeat(3,1fr);margin-bottom:7px;">
        ${opts.map(([k, lbl]) => `<button class="seg-btn ${st === k ? 'active' : ''}" data-st="${k}">${lbl}</button>`).join('')}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        <button class="device-btn" id="pet-btn-qiqi" style="width:100%;">🐱 撸美短“七七”</button>
        <button class="device-btn" id="pet-btn-tang" style="width:100%;">🐈 撸三花“糖糖”</button>
      </div>
    `;
    el.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.st;
        roomsCtrl.characters.setAvatarStation(k);
        renderAvatarControls();
        showToast(k === 'hidden' ? '已隐藏人物，切回 100% 原图纯建筑空景' : `开发者主角已前往：${btn.textContent}`);
      });
    });
    $('pet-btn-qiqi')?.addEventListener('click', () => {
      roomsCtrl.characters.petQiqi();
      showToast('美短“七七”开心地翘起尾巴发出呼噜声！(=^･ω･^=)');
    });
    $('pet-btn-tang')?.addEventListener('click', () => {
      roomsCtrl.characters.petTangtang();
      showToast('三花“糖糖”在客厅地毯上舒服地呼噜打盹~ (=^-ω-^=)');
    });
  }

  function renderDeviceControls() {
    renderAvatarControls();
    const el = $('device-controls');
    if (!el) return;
    const vState = roomsCtrl.vault.state;
    const gState = roomsCtrl.garage.state;
    const dState = roomsCtrl.dev.state;
    const wState = roomsCtrl.workshop.state;
    const lState = roomsCtrl.living.state;
    const gymState = roomsCtrl.gym.state;
    const libState = roomsCtrl.library.state;
    const grState = roomsCtrl.growth.state;
    const stState = roomsCtrl.studioTerrace.state;
    const gdState = roomsCtrl.garden?.state || { fountainOn: true, firepitOn: true };

    const btcLabels = { steady: '常亮', pulse: '脉动', off: '关闭' };
    const tmLabels = ['停止', '慢跑', '冲刺'];
    const klineLabels = { bull: '牛市', range: '震荡', bear: '回调' };
    const blindLabels = ['全开', '45°', '闭合'];

    el.innerHTML = `
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">🔐 1F 重型机械保险箱</div>
          <div class="device-sub">手轮旋转 → 4 根钢栓缩回 → 厚门开启与内灯</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="device-btn" id="dev-vault-pin">密码盘</button>
          <button class="device-btn ${vState.safeOpen ? 'on' : ''}" id="dev-vault-toggle">${vState.safeOpen ? '已开启' : '开启'}</button>
        </div>
      </div>
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">₿ 1F 比特币壁徽 &amp; 小保险箱</div>
          <div class="device-sub">72 齿精铣金徽 · 模式：${btcLabels[vState.btcMode]}</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="device-btn ${vState.btcMode !== 'off' ? 'on' : ''}" id="dev-btc-btn">${btcLabels[vState.btcMode]}</button>
          <button class="device-btn ${vState.miniOpen ? 'on' : ''}" id="dev-mini-btn">${vState.miniOpen ? '小箱开' : '小箱关'}</button>
        </div>
      </div>
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">🚗 1F 轿跑电车 &amp; 充电桩</div>
          <div class="device-sub">矩阵大灯地面光斑与螺旋充电桩呼吸灯</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="device-btn ${gState.headlightsOn ? 'on' : ''}" id="dev-car-lights">${gState.headlightsOn ? '车灯亮' : '车灯灭'}</button>
          <button class="device-btn ${gState.chargingOn ? 'on' : ''}" id="dev-charger">${gState.chargingOn ? '快充中' : '待机'}</button>
        </div>
      </div>
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">🖨️ 1F 3D 打印机 &amp; ☕ 客厅咖啡机</div>
          <div class="device-sub">CoreXY 龙门打印逐层生长 / 意式咖啡蒸汽</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="device-btn ${wState.printing ? 'on' : ''}" id="dev-printer">${wState.printing ? '打印中' : '暂停'}</button>
          <button class="device-btn ${lState.brewing ? 'on' : ''}" id="dev-coffee">${lState.brewing ? '萃取中' : '保温'}</button>
        </div>
      </div>
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">🏃 2F 跑步机 · 📈 K 线屏 · 🪟 百叶窗</div>
          <div class="device-sub">二层三大空间机械与行情联动控制</div>
        </div>
        <div style="display:flex;gap:4px;">
          <button class="device-btn ${gymState.speedMode > 0 ? 'on' : ''}" id="dev-treadmill">${tmLabels[gymState.speedMode]}</button>
          <button class="device-btn on" id="dev-kline">${klineLabels[libState.klineMode]}</button>
          <button class="device-btn ${grState.blindsMode !== 2 ? 'on' : ''}" id="dev-blinds">${blindLabels[grState.blindsMode]}</button>
        </div>
      </div>
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">🎥 3F 电影机 &amp; 🔭 天台望远镜</div>
          <div class="device-sub">云台 REC 摇镜录制 / 赤道仪深空仰角切换</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="device-btn ${stState.cameraRec ? 'on' : ''}" id="dev-cam">${stState.cameraRec ? 'REC 录' : '待机'}</button>
          <button class="device-btn ${stState.telescopeZenith ? 'on' : ''}" id="dev-scope">${stState.telescopeZenith ? '深空角' : '地平角'}</button>
        </div>
      </div>
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">🤖 3F AI 机器人 &amp; 42U 算力机柜</div>
          <div class="device-sub">OLED 表情眼屏挥手 / 10 组刀片算力阵列</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="device-btn" id="dev-robot-wave">挥手</button>
          <button class="device-btn ${dState.serverHighLoad ? 'on' : ''}" id="dev-server-load">${dState.serverHighLoad ? '满载训练' : '常规'}</button>
        </div>
      </div>
      <div class="device-card">
        <div class="device-info">
          <div class="device-title">🌸 庭院叠水喷泉 &amp; 🔥 后院篝火炉</div>
          <div class="device-sub">三层石雕瀑布涟漪循环 / 玄武岩篝火摇曳火光</div>
        </div>
        <div style="display:flex;gap:5px;">
          <button class="device-btn ${gdState.fountainOn ? 'on' : ''}" id="dev-garden-fountain">${gdState.fountainOn ? '喷泉开' : '喷泉停'}</button>
          <button class="device-btn ${gdState.firepitOn ? 'on' : ''}" id="dev-garden-fire">${gdState.firepitOn ? '篝火燃' : '篝火灭'}</button>
        </div>
      </div>
    `;

    $('dev-vault-pin')?.addEventListener('click', () => openVaultModal());
    $('dev-vault-toggle')?.addEventListener('click', () => {
      const open = roomsCtrl.vault.toggleSafe();
      renderDeviceControls();
      showToast(open ? '保险箱手轮解锁，金库门已打开！' : '保险箱已锁定关闭');
    });
    $('dev-btc-btn')?.addEventListener('click', () => { roomsCtrl.vault.cycleBitcoinGlow(); renderDeviceControls(); });
    $('dev-mini-btn')?.addEventListener('click', () => { roomsCtrl.vault.toggleMiniSafe(); renderDeviceControls(); });
    $('dev-car-lights')?.addEventListener('click', () => { roomsCtrl.garage.toggleHeadlights(); renderDeviceControls(); });
    $('dev-charger')?.addEventListener('click', () => { roomsCtrl.garage.toggleCharging(); renderDeviceControls(); });
    $('dev-printer')?.addEventListener('click', () => { roomsCtrl.workshop.togglePrinter(); renderDeviceControls(); });
    $('dev-coffee')?.addEventListener('click', () => { roomsCtrl.living.toggleCoffee(); renderDeviceControls(); });
    $('dev-treadmill')?.addEventListener('click', () => { roomsCtrl.gym.cycleTreadmill(); renderDeviceControls(); });
    $('dev-kline')?.addEventListener('click', () => { roomsCtrl.library.cycleKlineMode(); renderDeviceControls(); });
    $('dev-blinds')?.addEventListener('click', () => { roomsCtrl.growth.cycleBlinds(); renderDeviceControls(); });
    $('dev-cam')?.addEventListener('click', () => { roomsCtrl.studioTerrace.toggleCameraRec(); renderDeviceControls(); });
    $('dev-scope')?.addEventListener('click', () => { roomsCtrl.studioTerrace.toggleTelescopeAngle(); renderDeviceControls(); });
    $('dev-robot-wave')?.addEventListener('click', () => {
      roomsCtrl.dev.triggerRobotGreeting();
      showToast('AI 伴侣机器人已向你挥手打招呼！');
    });
    $('dev-server-load')?.addEventListener('click', () => {
      const high = roomsCtrl.dev.toggleServerLoad();
      renderDeviceControls();
      showToast(high ? '服务器机柜进入满载 AI 训练模式' : '服务器机柜切回常规模式');
    });
    $('dev-garden-fountain')?.addEventListener('click', () => {
      roomsCtrl.garden?.toggleFountain();
      renderDeviceControls();
    });
    $('dev-garden-fire')?.addEventListener('click', () => {
      roomsCtrl.garden?.toggleFirepit();
      renderDeviceControls();
    });
  }

  function renderDoorsGrid() {
    const grid = $('doors-grid');
    if (!grid || !roomsCtrl.doors) return;
    const states = roomsCtrl.doors.getDoorStates();
    grid.innerHTML = INTERIOR_DOORS.map((d) => `
      <button class="light-toggle ${states[d.id] ? 'on' : ''}" data-door="${d.id}">
        <span>${d.label}</span>
        <span class="light-dot"></span>
      </button>
    `).join('');
    grid.querySelectorAll('.light-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opened = roomsCtrl.doors.toggleDoor(btn.dataset.door);
        renderDoorsGrid();
        const spec = INTERIOR_DOORS.find((x) => x.id === btn.dataset.door);
        if (spec) showToast(`${spec.label}木门：${opened ? '已打开' : '已关闭'}`);
      });
    });
  }

  $('btn-doors-all-open')?.addEventListener('click', () => {
    roomsCtrl.doors?.setAllDoors(true);
    renderDoorsGrid();
    showToast('全部 8 扇同层室内木门已平滑打开');
  });
  $('btn-doors-all-close')?.addEventListener('click', () => {
    roomsCtrl.doors?.setAllDoors(false);
    renderDoorsGrid();
    showToast('全部 8 扇同层室内木门已关闭上锁');
  });

  function renderRoomLightsGrid() {
    const grid = $('room-lights-grid');
    if (!grid) return;
    const states = lighting.getRoomLightStates();
    grid.innerHTML = ROOM_LIGHTS.map((rl) => `
      <button class="light-toggle ${states[rl.id] ? 'on' : ''}" data-zone="${rl.id}">
        <span>${rl.label}</span>
        <span class="light-dot"></span>
      </button>
    `).join('');
    grid.querySelectorAll('.light-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const on = lighting.toggleRoomLight(btn.dataset.zone);
        audio.playSwitch(on);
        renderRoomLightsGrid();
      });
    });
  }

  $('btn-lights-all-on')?.addEventListener('click', () => {
    lighting.setAllRoomLights(true);
    audio.playSwitch(true);
    renderRoomLightsGrid();
  });
  $('btn-lights-all-off')?.addEventListener('click', () => {
    lighting.setAllRoomLights(false);
    audio.playSwitch(false);
    renderRoomLightsGrid();
  });

  // Environment mode segmented buttons
  $('env-mode-group')?.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('env-mode-group').querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      lighting.setEnvironmentMode(btn.dataset.mode);
      audio.playSwitch(true);
    });
  });

  // Exposure & Bloom sliders
  $('rng-exposure')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('val-exposure').textContent = v.toFixed(2);
    engine.setExposure(v);
  });
  $('rng-bloom')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('val-bloom').textContent = v.toFixed(2);
    engine.setBloomStrength(v);
  });

  // ==================== WEATHER SYSTEM CONTROLS ====================
  function syncWeatherUI() {
    if (!weather) return;
    const mode = weather.state.mode;
    const preset = WEATHER_PRESETS[mode] || WEATHER_PRESETS.clear;
    const quickBtn = $('btn-weather-quick');
    if (quickBtn) {
      quickBtn.textContent = `${preset.icon} ${preset.short}`;
      quickBtn.classList.toggle('active', mode !== 'clear');
    }
    $('weather-mode-group')?.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.weather === mode);
    });
    const wSlider = $('rng-wind');
    const wVal = $('val-wind');
    if (wSlider && wVal) {
      wSlider.value = weather.state.windStrength.toFixed(2);
      wVal.textContent = weather.state.windStrength.toFixed(2);
    }
    const cloudBtn = $('btn-weather-clouds');
    if (cloudBtn) cloudBtn.textContent = weather.state.cloudsVisible ? '云层: 开' : '云层: 关';
    const autoBtn = $('btn-weather-auto');
    if (autoBtn) autoBtn.textContent = weather.state.autoCycle ? '轮播: 开' : '轮播: 关';
  }

  $('btn-weather-quick')?.addEventListener('click', () => {
    if (!weather) return;
    const mode = weather.cycleWeather();
    syncWeatherUI();
    const wp = WEATHER_PRESETS[mode];
    showToast(`天气系统已切换：${wp.icon} ${wp.label}`);
  });

  $('weather-mode-group')?.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!weather) return;
      weather.state.windOverride = null;
      weather.setWeather(btn.dataset.weather);
      syncWeatherUI();
      audio.playSwitch(true);
      const wp = WEATHER_PRESETS[btn.dataset.weather];
      if (wp) showToast(`天气系统已切换：${wp.icon} ${wp.label}`);
    });
  });

  $('rng-wind')?.addEventListener('input', (e) => {
    if (!weather) return;
    const v = Number(e.target.value);
    weather.setWindStrength(v);
    $('val-wind').textContent = v.toFixed(2);
  });

  $('btn-weather-clouds')?.addEventListener('click', () => {
    if (!weather) return;
    weather.setCloudsVisible(!weather.state.cloudsVisible);
    syncWeatherUI();
    audio.playSwitch(weather.state.cloudsVisible);
    showToast(weather.state.cloudsVisible ? '高模积云层已显示 ☁️' : '已隐藏天空积云层');
  });

  $('btn-weather-lightning')?.addEventListener('click', () => {
    if (!weather) return;
    weather.triggerLightning();
    showToast('⚡ 手动触发 3D 高空分叉闪电与雷鸣！');
  });

  $('btn-weather-auto')?.addEventListener('click', () => {
    if (!weather) return;
    weather.setAutoCycle(!weather.state.autoCycle);
    syncWeatherUI();
    showToast(weather.state.autoCycle ? '已开启四季天气自动轮播（每 16 秒演替）' : '已关闭天气自动轮播');
  });

  window.addEventListener('wb3d:weather-change', () => {
    syncWeatherUI();
  });

  // ==================== VAULT KEYPAD MODAL ====================
  let pinInput = '';
  const VAULT_PIN = '2027';

  function updateVaultScreen(msg = null) {
    const scr = $('vault-screen');
    if (!scr) return;
    if (msg) {
      scr.textContent = msg;
      return;
    }
    const open = roomsCtrl.vault.state.safeOpen;
    if (pinInput.length > 0) {
      scr.textContent = `PIN: ${pinInput.padEnd(4, '•')}`;
    } else {
      scr.textContent = open ? 'UNLOCKED · 金库门已开启' : 'LOCKED · 默认密码 2027';
    }
  }

  function openVaultModal() {
    pinInput = '';
    updateVaultScreen();
    $('vault-modal').hidden = false;
  }

  function initVaultKeypad() {
    const pad = $('vault-keypad');
    if (!pad) return;
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '↵'];
    pad.innerHTML = keys.map((k) => `<button class="vault-key" data-k="${k}">${k}</button>`).join('');
    pad.querySelectorAll('.vault-key').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.k;
        if (k === 'C') {
          pinInput = '';
          audio.playKeypadBeep(420);
          updateVaultScreen();
        } else if (k === '↵') {
          if (pinInput === VAULT_PIN) {
            audio.playKeypadBeep(980);
            roomsCtrl.vault.toggleSafe(true);
            renderDeviceControls();
            updateVaultScreen('ACCESS GRANTED · 开门中');
            showToast('密码 2027 验证通过，重型金库门正在旋轮开启！');
            pinInput = '';
          } else {
            audio.playKeypadBeep(240);
            updateVaultScreen('INVALID PIN · 重试 (2027)');
            pinInput = '';
          }
        } else if (pinInput.length < 4) {
          pinInput += k;
          audio.playKeypadBeep(560 + Number(k) * 35);
          updateVaultScreen();
          if (pinInput === VAULT_PIN) {
            setTimeout(() => {
              roomsCtrl.vault.toggleSafe(true);
              renderDeviceControls();
              updateVaultScreen('ACCESS GRANTED · 开门中');
              showToast('密码 2027 验证通过，重型金库门正在旋轮开启！');
              pinInput = '';
            }, 180);
          }
        }
      });
    });
    $('vault-modal-close')?.addEventListener('click', () => { $('vault-modal').hidden = true; });
    $('vault-quick-toggle')?.addEventListener('click', () => {
      const open = roomsCtrl.vault.toggleSafe();
      renderDeviceControls();
      updateVaultScreen();
      showToast(open ? '金库保险箱已打开' : '金库保险箱已上锁关闭');
    });
    $('vault-mini-toggle')?.addEventListener('click', () => {
      const open = roomsCtrl.vault.toggleMiniSafe();
      renderDeviceControls();
      showToast(open ? '桌面小保险箱已打开' : '桌面小保险箱已关闭');
    });
  }
  initVaultKeypad();

  // ==================== TOPOLOGY & REUSE INSPECTOR (WITH CLAY / WIREFRAME OVERRIDE) ====================
  function setDebugView(mode) {
    if (mode === debugViewMode) return;
    debugViewMode = mode;
    architecture.root.traverse((obj) => {
      if (!obj.isMesh) return;
      if (mode === 'pbr') {
        if (savedMaterials.has(obj.uuid)) {
          obj.material = savedMaterials.get(obj.uuid);
        }
      } else {
        if (!savedMaterials.has(obj.uuid)) {
          savedMaterials.set(obj.uuid, obj.material);
        }
        obj.material = mode === 'clay' ? mats.debugClay : mats.debugWireframe;
      }
    });
  }

  $('debug-view-group')?.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('debug-view-group').querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      setDebugView(btn.dataset.view);
    });
  });

  function renderInspector(fpsValue = 60) {
    const audit = registry.getAuditReport();
    const quick = $('tri-quick-badge');
    if (quick) {
      quick.textContent = `${(audit.renderedTris / 1000).toFixed(0)}k tris · 复用 ${audit.reuseRatio.toFixed(0)}%`;
    }
    const kpiEl = $('inspector-kpis');
    if (!kpiEl) return;
    kpiEl.innerHTML = `
      <div class="kpi-box">
        <div class="kpi-val">${audit.renderedTris.toLocaleString()}</div>
        <div class="kpi-lbl">等效渲染三角面（${fpsValue} FPS）</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-val">${audit.uniqueTris.toLocaleString()}</div>
        <div class="kpi-lbl">唯一原型面数（零重建复用率 ${audit.reuseRatio.toFixed(1)}%）</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-val" style="color:var(--ok);">${audit.heroPass10k} / ${audit.heroCount}</div>
        <div class="kpi-lbl">独立资产原型 ≥10,000 面达标</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-val">${engine.backendLabel}</div>
        <div class="kpi-lbl">活跃渲染后端 · ${audit.totalInstances} 个复用实例</div>
      </div>
    `;
    const countEl = $('inspector-proto-count');
    if (countEl) countEl.textContent = `${audit.prototypeCount} 类注册原型`;

    const tbody = $('inspector-proto-body');
    if (tbody) {
      tbody.innerHTML = audit.items.map((it) => `
        <tr>
          <td>${it.label}</td>
          <td class="${it.isHardwareInstanced ? 'tri-inst' : (it.meets10k ? 'tri-pass' : '')}">
            ${it.protoTris.toLocaleString()}${it.isHardwareInstanced ? ' /片' : ''}
          </td>
          <td>×${it.instances}</td>
          <td>${it.renderedTris.toLocaleString()}</td>
          <td>${it.glbSlot ? `<span class="glb-tag">${it.glbLoaded ? 'GLB✓' : it.glbSlot}</span>` : '—'}</td>
        </tr>
      `).join('');
    }
  }

  // ==================== TOP BAR BUTTONS & DRAWER TOGGLING ====================
  const toggleDrawer = (openId, closeId) => {
    const openEl = $(openId);
    const closeEl = $(closeId);
    if (closeEl) closeEl.hidden = true;
    if (openEl) {
      openEl.hidden = !openEl.hidden;
      if (!openEl.hidden && openId === 'inspector-drawer') renderInspector();
      if (!openEl.hidden && openId === 'control-drawer') {
        renderDeviceControls();
        renderDoorsGrid();
        renderRoomLightsGrid();
      }
    }
  };

  $('btn-toggle-controls')?.addEventListener('click', () => toggleDrawer('control-drawer', 'inspector-drawer'));
  $('btn-close-controls')?.addEventListener('click', () => { $('control-drawer').hidden = true; });
  $('btn-toggle-inspector')?.addEventListener('click', () => toggleDrawer('inspector-drawer', 'control-drawer'));
  $('btn-close-inspector')?.addEventListener('click', () => { $('inspector-drawer').hidden = true; });

  $('btn-reset-view')?.addEventListener('click', () => {
    activeRoomId = '__overview__';
    if (backCutaway) {
      backCutaway = false;
      architecture.setBackCutaway(false);
      $('btn-cutaway')?.classList.remove('active');
    }
    renderRoomDock();
    interaction.resetOverview();
    $('room-card').hidden = true;
  });

  $('btn-cutaway')?.addEventListener('click', () => {
    backCutaway = !backCutaway;
    architecture.setBackCutaway(backCutaway);
    $('btn-cutaway').classList.toggle('active', backCutaway);
    audio.playSwitch(backCutaway);
    showToast(backCutaway ? '背面外立面已开启透视模式（适合绕后观察室内）' : '背面外立面已恢复实墙');
  });

  $('btn-audio')?.addEventListener('click', () => {
    audio.setEnabled(!audio.enabled);
    $('btn-audio').textContent = audio.enabled ? '🔊 音效' : '🔇 静音';
    $('btn-audio').classList.toggle('active', !audio.enabled);
  });

  $('btn-toggle-privacy')?.addEventListener('click', async () => {
    privacyDemoMode = !privacyDemoMode;
    if (!privacyDemoMode && !wpBootstrap) await loadBootstrapData();
    const btn = $('btn-toggle-privacy');
    btn.textContent = privacyDemoMode ? '🔒 演示模式' : '📡 实时联动';
    btn.classList.toggle('active', !privacyDemoMode);
    syncBoardLiveData();
    if (activeRoomId) {
      const r = ROOMS.find((x) => x.id === activeRoomId);
      if (r) renderRoomCard(r);
    }
    showToast(privacyDemoMode ? '已切回隐私演示模式（账单与任务脱敏）' : '已接入 WorkPlatform 本地真实摘要数据');
  });

  // Listen to 3D direct-click device change events to sync UI + toast
  window.addEventListener('wb3d:device-change', (ev) => {
    renderDeviceControls();
    renderDoorsGrid();
    renderRoomLightsGrid();
    if (ev.detail?.message) showToast(ev.detail.message);
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'r') $('btn-reset-view')?.click();
    else if (k === 'c') $('btn-cutaway')?.click();
    else if (k === 'w') $('btn-weather-quick')?.click();
    else if (k === 'v') {
      const open = roomsCtrl.vault.toggleSafe();
      renderDeviceControls();
      showToast(open ? '快捷键 [V]：重型金库保险箱已开启' : '快捷键 [V]：重型金库保险箱已上锁');
    } else if (k === 'n') {
      const modes = ['studio', 'morning', 'dusk', 'night'];
      const next = modes[(modes.indexOf(lighting.getMode()) + 1) % modes.length];
      lighting.setEnvironmentMode(next);
      $('env-mode-group')?.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === next));
    }
  });

  renderRoomDock();
  renderDeviceControls();
  renderDoorsGrid();
  renderRoomLightsGrid();
  syncWeatherUI();
  renderInspector(60);

  return {
    renderInspector,
    getLiveStatsBanner,
    getKlineHeaderLabel,
    focusRoom,
    showToast
  };
}
