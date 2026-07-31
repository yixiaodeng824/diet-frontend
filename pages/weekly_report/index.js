// pages/weekly_report/index.js
const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'];
const MEAL_TYPE_CN = { 'breakfast': '早餐', 'lunch': '午餐', 'dinner': '晚餐', 'snack': '加餐' };
const MEAL_COLOR = { 'breakfast': '#e67e22', 'lunch': '#07c160', 'dinner': '#3498db', 'snack': '#95a5a6' };
const WEEK_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

Page({
  data: {
    isLoading: false,
    hasData: false,
    totalMeals: 0,
    // 按天分组的饮食数据（课表格式）
    weekDays: [],       // [{ dayLabel, date, meals: { breakfast: [...], lunch: [...], dinner: [...], snack: [...] } }]
    dailySummary: [],
    canteenSummary: [],
    // AI 报告
    aiReport: null,
    aiLoading: false,
    aiError: '',
  },

  onLoad() {
    this.loadWeeklyData();
  },

  onShow() {
    if (this.data.hasData) {
      this.loadWeeklyData();
    }
  },

  loadWeeklyData() {
    const app = getApp();
    const userInfo = app.globalData.userInfo || {};
    if (!userInfo.user_id) return;

    this.setData({ isLoading: true });

    app.request('/report/weekly/data?user_id=' + userInfo.user_id, {}, 'GET')
      .then(res => {
        if (res.success && res.data) {
          const d = res.data;
          // 构建课表格式
          const weekDays = this._buildWeekDays(d.grid || []);
          this.setData({
            totalMeals: d.total_meals,
            weekDays,
            dailySummary: d.daily_summary || [],
            canteenSummary: d.canteen_summary || [],
            hasData: true,
            isLoading: false,
          });
        } else {
          this.setData({ isLoading: false });
        }
      })
      .catch(() => {
        this.setData({ isLoading: false });
      });
  },

  // 把后端 grid 数据转成课表格式（每天固定 4 个餐段）
  _buildWeekDays(grid) {
    // 先把后端数据按日期索引
    const mealsByDate = {};
    (grid || []).forEach(day => {
      mealsByDate[day.date] = {};
      (day.meals || []).forEach(m => {
        mealsByDate[day.date][m.meal_type] = m.items || [];
      });
    });

    // 生成最近 7 天的日期（从 6 天前到今天）
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = this._formatDate(d);
      const dayOfWeek = d.getDay();
      const dayLabel = WEEK_DAYS[dayOfWeek];

      // 每天都有 4 个餐段，无数据则为空数组
      const meals = {};
      MEAL_TYPES.forEach(mt => {
        meals[mt] = mealsByDate[dateStr]?.[mt] || [];
      });

      days.push({
        date: dateStr,
        dayLabel,
        isToday: i === 0,
        meals,
        // 计算该日总热量
        totalCalories: MEAL_TYPES.reduce((sum, mt) => {
          return sum + (meals[mt] || []).reduce((s, item) => s + (item.calories || 0), 0);
        }, 0),
      });
    }
    return days;
  },

  _formatDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  // AI 周报
  generateReport() {
    const app = getApp();
    const userInfo = app.globalData.userInfo || {};
    if (!userInfo.user_id) return;

    this.setData({ aiLoading: true, aiError: '' });

    app.request('/report/weekly/ai?user_id=' + userInfo.user_id, {}, 'GET')
      .then(res => {
        if (res.success && res.data) {
          if (res.data.error) {
            this.setData({ aiLoading: false, aiError: res.data.error });
          } else {
            this.setData({ aiReport: res.data, aiLoading: false });
          }
        } else {
          this.setData({ aiLoading: false, aiError: '生成失败' });
        }
      })
      .catch(() => {
        this.setData({ aiLoading: false, aiError: '网络错误' });
      });
  },
});
