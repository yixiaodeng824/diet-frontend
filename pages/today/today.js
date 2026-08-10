// pages/today/today.js
const MEAL_TYPE_MAP = {
  'breakfast': '早餐',
  'lunch': '午餐',
  'dinner': '晚餐',
  'snack': '加餐',
};
const MEAL_TYPE_COLOR = {
  'breakfast': '#e67e22',
  'lunch': '#07c160',
  'dinner': '#3498db',
  'snack': '#95a5a6',
};

Page({
  data: {
    records: [],
    nutritionSum: {},
    isLoading: false,
  },

  onLoad() {
    this.loadTodayRecords();
  },

  onShow() {
    this.loadTodayRecords();
  },

  loadTodayRecords() {
    const app = getApp();
    const userInfo = app.globalData.userInfo || {};
    this.setData({ isLoading: true });
    app.request('/record/today?user_id=' + userInfo.user_id, {}, 'GET')
      .then(res => {
        if (res.success) {
          const sum = res.nutrition_sum || {};
          const nutritionSum = {
            calories: sum.calories ? Number(sum.calories).toFixed(1) : '0.0',
            protein: sum.protein ? Number(sum.protein).toFixed(1) : '0.0',
            carbs: sum.carbs ? Number(sum.carbs).toFixed(1) : '0.0',
            fat: sum.fat ? Number(sum.fat).toFixed(1) : '0.0',
          };
          // 补充餐次中文名和颜色
          const records = (res.records || []).map(r => ({
            ...r,
            meal_type_cn: MEAL_TYPE_MAP[r.meal_type] || '午餐',
            meal_type_color: MEAL_TYPE_COLOR[r.meal_type] || '#07c160',
          }));
          this.setData({ records, nutritionSum, isLoading: false });
        } else {
          this.setData({ isLoading: false });
        }
      })
      .catch(() => {
        this.setData({ isLoading: false });
      });
  },

  deleteRecord(e) {
    const id = e.currentTarget.dataset.id;
    const app = getApp();
    wx.showModal({
      title: '确认删除',
      content: '确定要删除这条进食记录吗？',
      success: (res) => {
        if (res.confirm) {
          app.request('/record/delete', { id }).then(resp => {
            if (resp.success) {
              wx.showToast({ title: '删除成功', icon: 'success' });
              this.loadTodayRecords();
            } else {
              wx.showToast({ title: '删除失败', icon: 'none' });
            }
          });
        }
      },
    });
  },
});
