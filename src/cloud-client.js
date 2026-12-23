import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './cloud-config.js?v=20261223b';
export const cloud = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
let client, household;
export async function getCloudClient() {
  if (!client) {
    const {createClient} = await import('https://esm.sh/@supabase/supabase-js@2.57.4');
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {storageKey:'mealio-session', detectSessionInUrl:false}
    });
  }
  return client;
}
export async function getHouseholdId() {
  if (!household) {
    const {data,error} = await client.rpc('open_archive');
    if (error || !data) throw new Error('Bu hesap ortak arşive erişemiyor.');
    household = data;
  }
  return household;
}
export async function authenticate() {
  const api = await getCloudClient();
  const dialog = document.querySelector('#login');
  const form = dialog.querySelector('form');
  const message = dialog.querySelector('[role=alert]');
  const {data:{session}} = await api.auth.getSession();
  if (!session) {
    dialog.addEventListener('cancel', e => e.preventDefault());
    dialog.showModal();
    await new Promise(resolve => {
      form.onsubmit = async e => {
        e.preventDefault();
        form.querySelector('button').disabled = true;
        try {
          const code = form.elements.activation.value.trim();
          if (code) {
            const password = form.elements.password.value;
            if (password.length < 12 || new TextEncoder().encode(password).length > 72) {
              message.textContent = 'Şifre en az 12 karakter, en fazla 72 bayt olmalı.';
              return;
            }
            const {data,error} = await api.functions.invoke('mealio-activate', {
              body:{email:form.elements.email.value.trim(),password,code}
            });
            if (error || !data?.ok) {
              message.textContent = 'Etkinleştirme başarısız. Kodu kontrol et. Hesabın zaten varsa kod alanını boş bırak.';
              return;
            }
            form.elements.activation.value = '';
          }
          const {error} = await api.auth.signInWithPassword({
            email:form.elements.email.value.trim(),password:form.elements.password.value
          });
          if (error) throw error;
          form.reset();
          dialog.close();
          resolve();
        } catch {
          message.textContent = 'Giriş yapılamadı. E-posta ve şifreni kontrol et.';
        } finally { form.querySelector('button').disabled = false; }
      };
    });
  }
  const exit = document.querySelector('#logout');
  exit.hidden = false;
  exit.onclick = async () => {
    const {error} = await api.auth.signOut({scope:'local'});
    if (error) alert('Çıkış yapılamadı. Tekrar dene.');
    else location.reload();
  };
  const {data} = await api.auth.getSession();
  api.auth.onAuthStateChange((event,next) => {
    if (!next || next.user.id !== data.session?.user.id) location.reload();
  });
}
