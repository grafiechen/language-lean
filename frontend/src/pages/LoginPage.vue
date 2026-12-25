<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useRoute } from 'vue-router'
import { IonPage, IonContent, onIonViewWillLeave } from '@ionic/vue'
import { useAuth } from '../features/auth/store'
import { apiUrl } from '../shared/api'
const identifier = ref('')
const password = ref('')
const auth = useAuth()
const router = useRouter()
const route = useRoute()
/** Ionic 隐藏页面不会卸载，离开登录页时也必须清除密码。 */
function clearPassword() { password.value = '' }
onIonViewWillLeave(clearPassword)
onBeforeUnmount(clearPassword)
/** 提交登录信息；成功后进入受保护的首页。 */
async function submit() {
  if (auth.busy || !identifier.value.trim() || !password.value) return
  if (await auth.login(identifier.value.trim(), password.value)) {
    clearPassword()
    if (route.query.next === 'oauth' && !auth.user?.mustChangePassword) {
      window.location.replace(apiUrl('/api/v1/oauth/resume'))
      return
    }
    await router.replace(auth.user?.mustChangePassword ? '/' : '/study')
  }
}
</script>
<template>
  <ion-page><ion-content>
    <main class="login">
      <p class="brand">LANGUAGE LEARN</p>
      <h1>继续学习</h1>
      <p v-if="route.query.closed === '1'" role="status">账号已注销。再次创建同名账号将从零开始。</p>
      <form @submit.prevent="submit">
        <label>用户名或邮箱<input type="text" v-model="identifier" name="username" required autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="输入用户名或邮箱"></label>
        <label>密码<input v-model="password" name="password" type="password" required autocomplete="current-password" enterkeyhint="go" placeholder="输入密码"></label>
        <p v-if="auth.error" class="error" role="alert">{{ auth.error }}</p>
        <button type="submit" :disabled="auth.busy || !identifier.trim() || !password">
          {{ auth.busy ? '正在登录…' : '登录' }}
        </button>
      </form>
      <div class="login-links">
        <router-link to="/forgot-password">忘记密码？</router-link>
        <router-link to="/offline">离线学习</router-link>
      </div>
    </main>
  </ion-content></ion-page>
</template>
