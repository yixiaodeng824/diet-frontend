// pages/index/index.js
// ============================================================
// 【开发 MOCK 开关】验收演示用：
//   USE_MOCK = true  → 直接用下面的 mock 数据渲染，不请求后端
//   USE_MOCK = false → 走真实接口（/record/today + /user/info，前端聚合）
// 验收完记得改回 false。
// ============================================================
const USE_MOCK = false;

Page({
  data: {
    // === 原有字段保留 ===
    userInfo: null,

    // === 以下初始值仅为 fallback，onLoad 时会从 API 覆盖 ===
    greetingPrefix: '你好，',
    userName: '',
    greetingSuffix: '!',
    todayDate: '',
    ringTitle: '今日热量',
    consumedCal: 0,
    targetCal: 2000,
    ringSeparator: ' / ',
    calUnit: 'kcal',
    weightUnit: 'g',
    pctUnit: '%',
    arrowIcon: '→',
    separator: '：',
    cameraPlus: '+',
    ringDashArray: 502.65,
    ringOffset: 502.65,
    // 环形进度百分比（consumedCal / targetCal，0~1），供 conic-gradient 计算角度
    ringPercent: 0,
    // 进度弧终点圆角收口坐标（rpx），由 calcRingCap 按角度算出
    ringCapLeft: 168,
    ringCapTop: 0,
    dietTitle: '今日饮食',
    nutrients: [],
    todayMeals: [],
    // === 兜底展示字段（后端无数据时的占位） ===
    defaultName: '朋友',
    emptyMealText: '还没有进食记录，点上方拍照记录一餐吧',
    defaultNutrients: [
      { name: '蛋白质', value: 0, unit: 'g', pct: 0 },
      { name: '碳水', value: 0, unit: 'g', pct: 0 },
      { name: '脂肪', value: 0, unit: 'g', pct: 0 },
    ],
  },

  onLoad() {
    this.loadUserInfo();
    this.updateDate();
    this.fetchTodayData();
  },

  onShow() {
    this.loadUserInfo();
    this.fetchTodayData();
  },

  // 动态日期
  updateDate() {
    const now = new Date();
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const w = ['周日','周一','周二','周三','周四','周五','周六'][now.getDay()];
    this.setData({ todayDate: `${m}月${d}日 ${w}` });
  },

  // 从后端拉取今日数据（核心：数据流动）
  fetchTodayData() {
    // ---- 开发 MOCK：验收环/分段条显示用，验收后把 USE_MOCK 改回 false ----
    if (USE_MOCK) {
      const mock = {
        consumedCal: 800,
        targetCal: 2000,
        ringTitle: '今日热量',
        dietTitle: '今日饮食',
        nutrients: [
          { name: '蛋白质', value: 40, unit: 'g', pct: 25 },
          { name: '碳水', value: 120, unit: 'g', pct: 50 },
          { name: '脂肪', value: 22, unit: 'g', pct: 25 },
        ],
        meals: [
          { id: 1, type: '午餐', mealName: '午餐', foodName: '鸡胸肉沙拉', calories: 420, barColor: '#8fb8a6' },
          { id: 2, type: '早餐', mealName: '早餐', foodName: '燕麦牛奶', calories: 380, barColor: '#6f9e8c' },
        ],
      };
      const NUTRI_COLORS = ['#3EA8F0', '#55D89B', '#F5B84E'];
      const NUTRI_GRADS = [
        'linear-gradient(90deg, #3EA8F0 0%, #55D89B 100%)',
        'linear-gradient(90deg, #55D89B 0%, #F5B84E 100%)',
        'linear-gradient(90deg, #F5B84E 0%, #F8CF80 100%)',
      ];
      let acc = 0;
      const nutrients = mock.nutrients.map((n, i) => {
        const pct = Number(n.pct) || 0;
        const start = acc;
        acc += pct;
        return {
          ...n,
          pctNum: pct,
          segStart: start,
          segEnd: acc,
          color: NUTRI_COLORS[i % NUTRI_COLORS.length],
          grad: NUTRI_GRADS[i % NUTRI_GRADS.length],
        };
      });
      const offset = this.data.ringDashArray * (1 - mock.consumedCal / mock.targetCal);
      const ringPercent = mock.targetCal > 0 ? Math.min(mock.consumedCal / mock.targetCal, 1) : 0;
      const cap = this.calcRingCap(ringPercent);
      this.setData({
        consumedCal: mock.consumedCal,
        targetCal: mock.targetCal,
        ringOffset: offset,
        ringPercent,
        ringCapLeft: cap.left,
        ringCapTop: cap.top,
        nutrients,
        todayMeals: mock.meals,
        dietTitle: mock.dietTitle,
        ringTitle: mock.ringTitle,
      });
      return;
    }

    const app = getApp();
    // 登录是异步的：首屏可能还没拿到 token，短暂重试几次再请求，避免空白
    if (!wx.getStorageSync('token') && (this._tokenRetry || 0) < 5) {
      this._tokenRetry = (this._tokenRetry || 0) + 1;
      setTimeout(() => this.fetchTodayData(), 600);
      return;
    }
    this._tokenRetry = 0;

    // 复用 app.js 的统一请求方法：自带 Authorization，401 时由 app.js 重登并重试一次
    // 只调用队友后端已有接口：GET /record/today（今日记录 + 今日营养合计）
    app.request('/record/today', {}, 'GET').then(res => {
      if (!res || !res.success) return;
      this._loadTargetCalories(res.records || [], res.nutrition_sum || {});
    }).catch(() => {});
  },

  // 目标热量：GET /user/info 拿到体重后按维持期 33 kcal/kg 估算，拿不到用 2000 兜底
  _loadTargetCalories(records, sum) {
    const app = getApp();
    app.request('/user/info', {}, 'GET').then(res => {
      const weight = res && res.success ? Number(res.weight) : 0;
      this._renderToday(records, sum, weight > 0 ? weight * 33 : 2000);
    }).catch(() => this._renderToday(records, sum, 2000));
  },

  // 首页展示用聚合：热量环 + 三营养素占能比 + 今日饮食列表（全部在前端算，不改接口）
  _renderToday(records, sum, targetCal) {
    const MEAL_CN = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '加餐' };
    const BAR_COLOR = { breakfast: '#6f9e8c', lunch: '#8fb8a6', dinner: '#7fb3a0', snack: '#c2d9cc' };
    // 营养素配色（蛋白/碳水/脂肪固定三色，与分析页保持一致）
    const NUTRI_COLORS = ['#3EA8F0', '#55D89B', '#F5B84E'];
    // 分段之间用渐变衔接，避免色块生硬断开
    const NUTRI_GRADS = [
      'linear-gradient(90deg, #3EA8F0 0%, #55D89B 100%)',
      'linear-gradient(90deg, #55D89B 0%, #F5B84E 100%)',
      'linear-gradient(90deg, #F5B84E 0%, #F8CF80 100%)',
    ];

    const consumedCal = Math.round(Number(sum.calories) || 0);
    const protein = Number(sum.protein) || 0;
    const carbs = Number(sum.carbs) || 0;
    const fat = Number(sum.fat) || 0;

    // 三营养素供能占比（4/4/9 kcal 每克），三项合计 100，供分段条使用
    const pEnergy = protein * 4;
    const cEnergy = carbs * 4;
    const fEnergy = fat * 9;
    const energyTotal = pEnergy + cEnergy + fEnergy;
    let pPct = 0;
    let cPct = 0;
    if (energyTotal > 0) {
      pPct = Math.round(pEnergy / energyTotal * 100);
      cPct = Math.round(cEnergy / energyTotal * 100);
    }
    const fPct = energyTotal > 0 ? Math.max(100 - pPct - cPct, 0) : 0;

    let acc = 0;
    const nutrients = [
      { name: '蛋白质', value: Number(protein.toFixed(1)), unit: 'g', pct: pPct },
      { name: '碳水', value: Number(carbs.toFixed(1)), unit: 'g', pct: cPct },
      { name: '脂肪', value: Number(fat.toFixed(1)), unit: 'g', pct: fPct },
    ].map((n, i) => {
      const start = acc;
      acc += n.pct;
      return {
        ...n,
        pctNum: n.pct,
        segStart: start,
        segEnd: acc,
        color: NUTRI_COLORS[i % NUTRI_COLORS.length],
        grad: NUTRI_GRADS[i % NUTRI_GRADS.length],
      };
    });

    const meals = (records || []).map(r => ({
      id: r.id,
      type: r.meal_type || 'lunch',
      mealName: MEAL_CN[r.meal_type] || '午餐',
      foodName: r.food_name,
      calories: Math.round(Number(r.calories) || 0),
      barColor: BAR_COLOR[r.meal_type] || '#8fb8a6',
    }));

    // 计算环形缺口
    const offset = this.data.ringDashArray * (1 - consumedCal / targetCal);
    // 环形百分比（0~1），conic-gradient 用；超目标时封顶 100%
    const ringPercent = targetCal > 0 ? Math.min(consumedCal / targetCal, 1) : 0;
    const cap = this.calcRingCap(ringPercent);

    this.setData({
      consumedCal: consumedCal,
      targetCal: Math.round(targetCal),
      ringOffset: offset,
      ringPercent,
      ringCapLeft: cap.left,
      ringCapTop: cap.top,
      nutrients,
      todayMeals: meals,         // [{id, type, mealName, foodName, calories, barColor}, ...]
      dietTitle: '今日饮食',
      ringTitle: '今日热量'
    });
  },

  // 计算进度弧终点（圆角收口小圆点）的左上角坐标，纯展示计算
  // 与 wxss 几何保持一致：环外径 336rpx、环宽 40rpx（中线半径 148rpx）、圆心 168rpx、点直径 40rpx
  calcRingCap(percent) {
    const p = Math.max(0, Math.min(Number(percent) || 0, 1));
    const rad = (p * 360) * Math.PI / 180;
    const C = 168;   // 圆心（外径 336rpx）
    const R = 148;   // 环中线半径 = (336 - 40) / 2
    const D = 20;    // 半径偏移（点直径的一半，与环宽 40rpx 一致）
    return {
      left: Number((C + R * Math.sin(rad) - D).toFixed(1)),
      top: Number((C - R * Math.cos(rad) - D).toFixed(1)),
    };
  },

  loadUserInfo() {
    const userInfo = getApp().globalData.userInfo;
    this.setData({
      userInfo: userInfo,
      userName: userInfo && userInfo.nickName ? userInfo.nickName : ''
    });
  },

  // === 页面跳转 ===
  // 跳转到拍照分析页面
  goToAnalysis() {
    wx.navigateTo({
      url: '/pages/analysis/analysis'
    });
  },
  goToToday() {
    // today 是 tabBar 页面，只能用 switchTab，用 navigateTo 会静默失败
    wx.switchTab({
      url: '/pages/today/today'
    });
  },
  // 跳转到周报页面
  goToWeeklyReport() {
    wx.navigateTo({
      url: '/pages/weekly_report/index'
    });
  },
  // 跳转到推荐页面
  goToRecommendation() {
    if (!this.data.userInfo || !this.data.userInfo.goal) {
      wx.showToast({
        title: '请先完善个人信息',
        icon: 'none'
      });
      wx.switchTab({
        url: '/pages/profile/profile'
      });
      return;
    }

    wx.navigateTo({
      url: '/pages/recommendation/recommendation'
    });
  }
})
