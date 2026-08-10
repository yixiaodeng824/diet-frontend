// pages/analysis/analysis.js
Page({
  data: {
    imageUrl: '',
    isLoading: false,
    // YOLO
    yoloResult: null,
    // DeepSeek
    deepseekResult: null,
    deepseekLoading: false,
    deepseekUnavailable: false,
    // 打字机效果
    aiTyping: false,        // 是否正在打字中
    aiDisplayText: '',      // 当前已显示的文字
    aiTypingDone: false,    // 打字是否完成
  },

  _typingTimer: null,

  // 选择图片
  chooseImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFilePath = res.tempFilePaths[0];
        this.setData({ imageUrl: tempFilePath });
        this.uploadAndDetect(tempFilePath);
      },
    });
  },

  // 上传图片（带登录 token；token 失效自动重登重传一次）
  _uploadImage(filePath, isRetry = false) {
    const app = getApp();
    return new Promise((resolve, reject) => {
      wx.uploadFile({
        url: app.globalData.baseUrl + '/detect',
        filePath: filePath,
        name: 'image',
        header: {
          'Authorization': 'Bearer ' + (app.globalData.token || '')
        },
        success: (uploadRes) => {
          if (uploadRes.statusCode === 401 && !isRetry) {
            app.reLogin().then(() => {
              this._uploadImage(filePath, true).then(resolve).catch(reject);
            }).catch(reject);
          } else {
            resolve(uploadRes);
          }
        },
        fail: reject,
      });
    });
  },

  // 第一步：上传 → YOLO 识别
  async uploadAndDetect(filePath) {
    this._stopTyping();
    this.setData({
      isLoading: true,
      yoloResult: null,
      deepseekResult: null,
      deepseekUnavailable: false,
      aiDisplayText: '',
      aiTyping: false,
      aiTypingDone: false,
    });

    try {
      wx.showLoading({ title: '识别中...', mask: true });

      const uploadRes = await this._uploadImage(filePath);

      const result = JSON.parse(uploadRes.data);
      if (!result.success) {
        throw new Error(result.message || '识别失败');
      }

      const food = result.data[0];
      this.setData({
        yoloResult: {
          food_name: food.foodName,
          confidence: food.confidence || 0,
          confidence_rate: food.confidenceRate || '--',
          nutrition: {
            calories: food.calories,
            protein: food.protein,
            carbs: food.carbs,
            fat: food.fat,
          },
        },
      });
      wx.hideLoading();
    } catch (error) {
      console.error('识别失败:', error);
      wx.hideLoading();
      wx.showToast({ title: '识别失败，请重试', icon: 'none' });
    } finally {
      this.setData({ isLoading: false });
    }
  },

  // 第二步：AI 深度分析 → 打字机效果展示
  aiAnalysis() {
    const yolo = this.data.yoloResult;
    if (!yolo) return;

    this._stopTyping();
    this.setData({
      deepseekResult: {},
      deepseekLoading: false,
      deepseekUnavailable: false,
      aiTyping: true,          // 进入"流式"状态
      aiTypingDone: false,
      aiDisplayText: '⏳ AI 思考中',
    });

    // 分阶段更新状态文字，让用户感觉在逐步推进
    const statusTimer = setTimeout(() => {
      this.setData({ aiDisplayText: '🔍 联网搜索中' });
    }, 800);
    const statusTimer2 = setTimeout(() => {
      this.setData({ aiDisplayText: '📝 生成分析报告' });
    }, 1800);

    getApp().request('/deepseek/query', {
      food_name: yolo.food_name,
      nutrition: yolo.nutrition,
    }).then(res => {
      clearTimeout(statusTimer);
      clearTimeout(statusTimer2);
      if (res.success && res.data) {
        if (res.data.error) {
          this.setData({ deepseekUnavailable: true, aiTyping: false });
        } else {
          this.setData({ deepseekResult: res.data });
          // 等一帧再开始打字，显得更自然
          setTimeout(() => this._startTyping(res.data), 100);
        }
      } else {
        this.setData({ deepseekUnavailable: true, aiTyping: false });
      }
    }).catch(() => {
      clearTimeout(statusTimer);
      clearTimeout(statusTimer2);
      this.setData({ deepseekUnavailable: true, aiTyping: false });
    });
  },

  // ── 打字机效果 ──
  _buildFullText(deepseek) {
    const parts = [];
    if (deepseek.description) parts.push('📖 ' + deepseek.description);
    if (deepseek.nutrition_benefits) parts.push('\n\n🥗 营养功效\n' + deepseek.nutrition_benefits);
    if (deepseek.health_tips) parts.push('\n\n💡 健康建议\n' + deepseek.health_tips);
    if (deepseek.pairing_suggestions) parts.push('\n\n🍽️ 搭配推荐\n' + deepseek.pairing_suggestions);
    if (deepseek.cooking_methods && deepseek.cooking_methods.length) {
      parts.push('\n\n👨‍🍳 推荐做法\n' + deepseek.cooking_methods.map((m, i) => `${i + 1}. ${m}`).join('\n'));
    }
    if (deepseek.calorie_level) parts.push('\n\n🔥 热量等级 ' + deepseek.calorie_level);
    if (deepseek.search_summary) parts.push('\n\n🔍 ' + deepseek.search_summary);
    return parts.join('\n');
  },

  _startTyping(deepseek) {
    const fullText = this._buildFullText(deepseek);
    if (!fullText) {
      this.setData({ aiTyping: false, aiTypingDone: true });
      return;
    }

    this.setData({ aiTyping: true, aiTypingDone: false });

    let index = 0;
    // 前 20 个字快速出（消除等待感），后面正常速度
    let fastMode = true;
    let fastCount = 0;

    const typeNext = () => {
      if (index >= fullText.length) {
        this._typingTimer = null;
        this.setData({ aiTyping: false, aiTypingDone: true });
        return;
      }

      const char = fullText[index];
      const step = fastMode ? 1 : (char === '\n' || char === '。') ? 1 : Math.floor(Math.random() * 2) + 1;
      // 快速模式 5ms, 标点 60ms, 正常 20ms
      const delay = fastMode ? 5 : (char === '\n' || char === '。') ? 60 : 20;

      const nextIndex = Math.min(index + step, fullText.length);
      this.setData({ aiDisplayText: fullText.substring(0, nextIndex) });
      index = nextIndex;

      fastCount += step;
      if (fastCount >= 15) fastMode = false;

      this._typingTimer = setTimeout(typeNext, delay);
    };

    this._typingTimer = setTimeout(typeNext, 10);
  },

  _stopTyping() {
    if (this._typingTimer) {
      clearInterval(this._typingTimer);
      this._typingTimer = null;
    }
  },

  // 保存到今日饮食
  saveToTodayRecord() {
    const app = getApp();
    const userInfo = app.globalData.userInfo || {};
    const yolo = this.data.yoloResult;
    if (!yolo) return;

    wx.showActionSheet({
      itemList: ['早餐', '午餐', '晚餐', '加餐'],
      success(res) {
        const mealTypes = ['breakfast', 'lunch', 'dinner', 'snack'];
        const mealType = mealTypes[res.tapIndex] || 'lunch';

        wx.showLoading({ title: '保存中...' });
        app.request('/record/add', {
          user_id: userInfo.user_id,
          meal_type: mealType,
          foods: [{
            name: yolo.food_name,
            calories: yolo.nutrition.calories,
            protein: yolo.nutrition.protein,
            carbs: yolo.nutrition.carbs,
            fat: yolo.nutrition.fat,
          }],
        }).then(() => {
          wx.hideLoading();
          wx.showToast({ title: '已保存到今日饮食', icon: 'success' });
        }).catch(() => {
          wx.hideLoading();
          wx.showToast({ title: '保存失败', icon: 'none' });
        });
      },
    });
  },

  onLoad() {},
  onReady() {},
  onShow() {},
  onHide() {},
  onUnload() {
    this._stopTyping();
  },
  onPullDownRefresh() {},
  onReachBottom() {},
  onShareAppMessage() {},
});
