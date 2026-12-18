/**
 * Canonical Architectural Layout, 11-Space Bounds, Camera Presets & WorkPlatform Mapping
 * 1 unit = 1 meter. Building centered at X = 0, bottom of oak plinth at Y = 0.
 */

export const ARCH = {
  // Plinth
  woodPlinth: { w: 20.4, h: 0.28, d: 7.4, z: 0.15 },
  stonePlinth: { w: 19.6, h: 0.37, d: 6.7, z: 0.12 },
  // Building shell outer footprint
  xMin: -8.70,
  xMax: 8.70,
  zBack: -2.80,
  zFront: 2.40,
  wallT: 0.28,
  partT: 0.22,
  // Floor elevations (top surface of floor slab)
  y1: 0.65,
  y1Ceil: 3.55,
  y2: 3.82,
  y2Ceil: 6.72,
  y3: 6.99,
  // Pitched attic roof span (covers 3F-CL Video Studio & 3F-CR AI Dev Room)
  atticXMin: -4.35,
  atticXMax: 4.57,
  atticEaveY: 9.48,
  atticRidgeY: 11.28,
  atticCenterX: 0.11,
  // Column X dividers
  col1Right: -4.35,
  f1WorkshopRight: 0.45,
  f1VaultRight: 4.35,
  f2LibraryRight: 2.05,
  f3AtticMidX: 0.06
};

export const OVERVIEW_CAMERA = {
  position: [0.35, 7.85, 34.4],
  target: [0.35, 4.95, -0.45]
};

export const BACK_EXTERIOR_CAMERA = {
  position: [-13.4, 13.4, -27.8],
  target: [0.4, 4.0, -1.6]
};

export const ROOMS = [
  {
    id: 'vault',
    floor: '1F',
    name: '财富金库',
    shortName: '1F 金库',
    icon: '🔐',
    milestone: 'M1',
    wpCategory: '08_财富记录',
    wpLabel: '财富记录',
    bounds: { x0: 0.67, x1: 4.35, y0: 0.65, y1: 3.55, z0: -2.52, z1: 2.20 },
    camera: { position: [2.55, 2.35, 7.15], target: [2.55, 1.85, -0.35] },
    lightId: 'vault',
    description: '重型机械金库保险箱（密码盘/手轮/铰链厚门可开启并点亮内灯展示金条与硬件钱包）、桌面小保险箱、金色 ₿ 发光体、胡桃木大班台与文件柜。',
    highlightAssets: ['重型机械保险箱', '金色 ₿ 徽章', '胡桃木大班台', '真皮旋转大班椅']
  },
  {
    id: 'garage',
    floor: '1F',
    name: '电车车库',
    shortName: '1F 车库',
    icon: '🚗',
    milestone: 'M1',
    wpCategory: '09_其他',
    wpLabel: '其他事务',
    bounds: { x0: -8.42, x1: -4.35, y0: 0.65, y1: 3.55, z0: -2.52, z1: 2.20 },
    camera: { position: [-5.85, 2.38, 9.25], target: [-6.45, 1.55, -0.35] },
    lightId: 'garage',
    description: '古铜金属漆溜背轿跑电车（矩阵大灯/尾灯与充电呼吸光可控）、壁挂充电桩与螺旋枪线、挂墙公路自行车、哑光灰储物橱柜与洞洞板工具台。',
    highlightAssets: ['古铜轿跑电车', '10 辐涡轮轮毂×4', '挂墙公路自行车', '充电桩与橱柜台']
  },
  {
    id: 'dev',
    floor: '3F',
    name: 'AI 开发机房',
    shortName: '3F 开发',
    icon: '🤖',
    milestone: 'M1',
    wpCategory: '05_开发计划',
    wpLabel: '开发计划',
    bounds: { x0: 0.17, x1: 4.35, y0: 6.99, y1: 10.6, z0: -2.52, z1: 2.20 },
    camera: { position: [2.25, 9.15, 7.55], target: [2.25, 8.22, -0.45] },
    lightId: 'dev',
    description: '42U 玻璃门算力服务器机柜（10 组刀片与呼吸 LED 阵列）、可交互 AI 伴侣机器人（OLED 表情眼屏与挥手动画）、双编码动态屏工位与极简线性吊灯。',
    highlightAssets: ['42U 服务器机柜', 'AI 伴侣机器人', '双屏编码工位', '工学网布椅（复用）']
  },
  {
    id: 'workshop',
    floor: '1F',
    name: '创客工坊',
    shortName: '1F 工坊',
    icon: '🛠️',
    milestone: 'FULL',
    wpCategory: '__TOOLS__',
    wpLabel: '共享工具库',
    bounds: { x0: -4.13, x1: 0.45, y0: 0.65, y1: 3.55, z0: -2.52, z1: 2.20 },
    camera: { position: [-1.85, 2.38, 7.65], target: [-1.85, 1.72, -0.35] },
    lightId: 'workshop',
    description: 'CoreXY 全封闭高速 3D 打印机（可动龙门架与逐层生长模型）、重型木工台、全套洞洞板工具、中岛台、五层金属货架与实时切片电脑工位。',
    highlightAssets: ['CoreXY 3D 打印机', '木工洞洞板工具墙', '12 组实例化收纳箱', 'CAD 切片动态屏']
  },
  {
    id: 'living',
    floor: '1F',
    name: '猫咪客厅',
    shortName: '1F 客厅',
    icon: '🛋️',
    milestone: 'FULL',
    wpCategory: '__PERSONAL__',
    wpLabel: '个人看板',
    bounds: { x0: 4.57, x1: 8.42, y0: 0.65, y1: 3.55, z0: -2.52, z1: 2.20 },
    camera: { position: [6.45, 2.38, 7.6], target: [6.45, 1.68, -0.25] },
    lightId: 'living',
    description: '暖光陶瓷穹顶吊灯、Loop 细分三人布艺沙发、茶几地毯、实木边柜与带微蒸汽的意式半自动咖啡机、落地纱帘、猫窝以及正在打盹的三花猫“糖糖”。',
    highlightAssets: ['三花猫“糖糖”', '意式咖啡机微蒸汽', '三人布艺沙发组', '落地纱帘与穹顶灯']
  },
  {
    id: 'gym',
    floor: '2F',
    name: '健身活力房',
    shortName: '2F 健身',
    icon: '💪',
    milestone: 'FULL',
    wpCategory: '__PERSONAL__',
    wpLabel: '个人看板',
    bounds: { x0: -8.42, x1: -4.35, y0: 3.82, y1: 6.72, z0: -2.52, z1: 2.20 },
    camera: { position: [-6.15, 5.55, 7.85], target: [-6.35, 4.95, -0.25] },
    lightId: 'gym',
    description: '商用智能跑步机（动态履带三档调速 + 实时心率配速屏）、三层哑铃架与 12 支实例化六角哑铃、可调卧推凳、铸铁壶铃、紫色瑜伽垫与整墙镜面。',
    highlightAssets: ['动态履带跑步机', '12 支实例化哑铃', '卧推凳与壶铃', '全高健身镜墙']
  },
  {
    id: 'library',
    floor: '2F',
    name: '书房金融区',
    shortName: '2F 书房',
    icon: '📚',
    milestone: 'FULL',
    wpCategory: '02_阅读计划',
    wpLabel: '阅读计划',
    bounds: { x0: -4.13, x1: 2.05, y0: 3.82, y1: 6.72, z0: -2.52, z1: 2.20 },
    camera: { position: [-0.95, 5.48, 8.65], target: [-1.05, 4.95, -0.35] },
    lightId: 'library',
    description: 'L 型通顶胡桃木大书墙与黄铜轨道滚轮木梯（188 本硬件实例化精装书）、奶油单人阅读沙发与茶几、65 寸动态金融 K 线大屏与胡桃木格栅电视柜。',
    highlightAssets: ['L 型通顶大书墙', '188 本实例化精装书', '65 寸动态 K 线屏', '奶油单人阅读沙发']
  },
  {
    id: 'growth',
    floor: '2F',
    name: '习惯成长室',
    shortName: '2F 成长',
    icon: '🌱',
    milestone: 'FULL',
    wpCategory: '06_个人成长',
    wpLabel: '个人成长',
    bounds: { x0: 2.27, x1: 8.42, y0: 3.82, y1: 6.72, z0: -2.52, z1: 2.20 },
    camera: { position: [5.35, 5.52, 8.65], target: [5.35, 4.95, -0.35] },
    lightId: 'growth',
    description: '习惯追踪打卡白板、五维核心能力雷达黑板、4 枚精铣挂墙荣誉奖牌、可调进光角度实木百叶窗、双书桌小画架，以及正在楼梯旁漫步的美短猫“七七”。',
    highlightAssets: ['美短银虎斑“七七”', '白板雷达与 4 枚奖牌', '18 叶可调百叶窗', '复用工学椅与摇臂灯']
  },
  {
    id: 'studio',
    floor: '3F',
    name: '视频游戏室',
    shortName: '3F 剪辑',
    icon: '🎬',
    milestone: 'FULL',
    wpCategory: '03_视频制作',
    wpLabel: '视频制作',
    bounds: { x0: -4.13, x1: -0.05, y0: 6.99, y1: 10.6, z0: -2.52, z1: 2.20 },
    camera: { position: [-2.12, 8.95, 7.85], target: [-2.10, 8.2, -0.45] },
    lightId: 'studio',
    description: '6 盏坡顶轨道射灯、电影云台摄影机（REC 摇镜可控）、民谣木吉他、楔形吸音棉阵列、4 只监听音箱、墙挂游戏手柄，以及 NLE 剪辑轨道 / 3D 游戏双动态屏。',
    highlightAssets: ['云台电影摄影机', '民谣原声木吉他', '剪辑/游戏双动态屏', '4 只实例化监听音箱']
  },
  {
    id: 'terrace-left',
    floor: '3F',
    name: '绿植阳台',
    shortName: '3F 左露台',
    icon: '🌿',
    milestone: 'FULL',
    wpCategory: '__PERSONAL__',
    wpLabel: '个人看板',
    bounds: { x0: -8.70, x1: -4.35, y0: 6.99, y1: 9.5, z0: -2.80, z1: 2.40 },
    camera: { position: [-6.5, 8.9, 8.1], target: [-6.5, 7.75, 0.0] },
    lightId: 'terrace',
    description: '全景实木横条护栏与多株复用高模热带陶盆绿植，还原参考图清爽开阔的屋顶阳台层次。',
    highlightAssets: ['实木横条护栏', '4 株复用陶盆绿植']
  },
  {
    id: 'terrace-right',
    floor: '3F',
    name: '天文灵感露台',
    shortName: '3F 右露台',
    icon: '🔭',
    milestone: 'FULL',
    wpCategory: '01_idea记录',
    wpLabel: 'idea 记录',
    bounds: { x0: 4.57, x1: 8.70, y0: 6.99, y1: 9.6, z0: -2.80, z1: 2.40 },
    camera: { position: [6.55, 8.95, 8.15], target: [6.55, 8.05, 0.0] },
    lightId: 'terrace',
    description: '14 条木质凉亭格栅与透明玻璃护栏、赤道仪折射天文望远镜（可切深空仰角）、灯泡流程图灵感画架与实木软垫休闲椅。',
    highlightAssets: ['赤道仪天文望远镜', '灯泡流程图灵感画架', '户外实木休闲椅', '凉亭格栅与玻璃护栏']
  },
  {
    id: 'garden',
    floor: '庭院',
    name: '四季庭院花园',
    shortName: '庭院花园',
    icon: '🌸',
    milestone: 'FULL',
    wpCategory: '__PERSONAL__',
    wpLabel: '个人看板',
    bounds: { x0: -16.6, x1: 17.4, y0: 0.0, y1: 6.0, z0: -9.4, z1: 7.8 },
    camera: { position: [12.4, 5.2, 11.4], target: [13.5, 1.15, 0.55] },
    lightId: 'garden',
    description: '环绕别墅底座的立体景观花园：锦鲤荷花池与三层石雕叠水喷泉（水泵可控）、3 株复用樱枫主景树（随风摇曳/落樱变色/雪盖）、柚木茶歇长椅、8 盏花岗岩景观石灯、左侧雪松香草种植箱、后院木拱花架与可点熄玄武岩篝火炉。',
    highlightAssets: ['锦鲤池与叠水喷泉', '复用樱枫树与风动树冠', '8 盏花岗岩景观灯', '后院篝火与拱门花架']
  }
];

export const ROOM_LIGHTS = [
  { id: 'vault', label: '1F 财富金库', defaultOn: true },
  { id: 'garage', label: '1F 电车车库', defaultOn: true },
  { id: 'dev', label: '3F AI 开发室', defaultOn: true },
  { id: 'workshop', label: '1F 创客工坊', defaultOn: true },
  { id: 'living', label: '1F 猫咪客厅', defaultOn: true },
  { id: 'gym', label: '2F 健身活力房', defaultOn: true },
  { id: 'library', label: '2F 书房金融区', defaultOn: true },
  { id: 'growth', label: '2F 习惯成长室', defaultOn: true },
  { id: 'studio', label: '3F 视频剪辑室', defaultOn: true },
  { id: 'garden', label: '庭院景观石灯', defaultOn: true }
];

/**
 * 8 Same-Floor Interior Wooden Doors connecting every adjacent room cleanly (0 furniture collisions).
 * Each door punches an exact opening in architecture.js and mounts a reused >=10k-tri hinged wooden door!
 */
export const INTERIOR_DOORS = [
  // 1F (3 doors)
  { id: 'door-1f-garage-workshop', floor: '1F', label: '1F 车库 ↔ 工坊', x: -4.24, y: ARCH.y1 + 0.02, z:  1.18, w: 0.90, h: 2.12, swingDir: -1, hingeSign: -1 },
  { id: 'door-1f-workshop-vault',  floor: '1F', label: '1F 工坊 ↔ 金库', x:  0.56, y: ARCH.y1 + 0.02, z:  1.52, w: 0.90, h: 2.12, swingDir: -1, hingeSign:  1 },
  { id: 'door-1f-vault-living',    floor: '1F', label: '1F 金库 ↔ 客厅', x:  4.46, y: ARCH.y1 + 0.02, z: -0.24, w: 0.90, h: 2.12, swingDir:  1, hingeSign: -1 },
  // 2F (2 doors)
  { id: 'door-2f-gym-library',     floor: '2F', label: '2F 健身 ↔ 书房', x: -4.24, y: ARCH.y2 + 0.02, z:  1.48, w: 0.90, h: 2.12, swingDir:  1, hingeSign: -1 },
  { id: 'door-2f-library-growth',  floor: '2F', label: '2F 书房 ↔ 成长', x:  2.16, y: ARCH.y2 + 0.02, z:  1.54, w: 0.90, h: 2.12, swingDir:  1, hingeSign:  1 },
  // 3F (3 doors)
  { id: 'door-3f-terrace-studio',  floor: '3F', label: '3F 左露台 ↔ 剪辑', x: -4.24, y: ARCH.y3 + 0.02, z: -1.42, w: 0.90, h: 2.04, swingDir: -1, hingeSign: -1 },
  { id: 'door-3f-studio-dev',      floor: '3F', label: '3F 剪辑 ↔ AI机房', x:  0.06, y: ARCH.y3 + 0.02, z:  1.00, w: 0.90, h: 2.12, swingDir:  1, hingeSign: -1 },
  { id: 'door-3f-dev-terrace',     floor: '3F', label: '3F AI机房 ↔ 右露台', x: 4.46, y: ARCH.y3 + 0.02, z: -0.48, w: 0.90, h: 2.04, swingDir:  1, hingeSign: -1 }
];
