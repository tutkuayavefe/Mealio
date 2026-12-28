import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './cloud-config.js?v=20261223b';
export const cloud = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
let client, household, guestClient;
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
    const api = await getCloudClient();
    const {data,error} = await api.rpc('open_archive');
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
    const mode = await new Promise(resolve => {
      const guest = dialog.querySelector('#guest-login');
      if (guest) guest.onclick = () => { form.reset(); dialog.close(); resolve('guest'); };
      form.onsubmit = async e => {
        e.preventDefault();
        form.querySelector('button[type=submit]').disabled = true;
        if (guest) guest.disabled = true;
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
          resolve('member');
        } catch {
          message.textContent = 'Giriş yapılamadı. E-posta ve şifreni kontrol et.';
        } finally { form.querySelector('button[type=submit]').disabled = false; if (guest) guest.disabled = false; }
      };
    });
    if (mode === 'guest') {
      const exit = document.querySelector('#logout');
      exit.textContent = 'Giriş yap';
      exit.hidden = false;
      exit.onclick = () => location.reload();
      return 'guest';
    }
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
  return 'member';
}

// A guest uses a different, non-persistent anonymous client. Never reuse a member session.
export async function listGuestData() {
  if (!guestClient) {
    const {createClient} = await import('https://esm.sh/@supabase/supabase-js@2.57.4');
    guestClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth:{storageKey:'mealio-guest',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
    });
  }
  const { data, error } = await guestClient.rpc('guest_archive');
  if (error || !data) throw new Error('Misafir tarifleri şu anda açılamıyor.');
  const meals = data.meals ?? [];
  const paths = meals.map(meal => meal.photoPath).filter(Boolean);
  const signed = paths.length ? await guestClient.storage.from('meal-photos').createSignedUrls(paths, 3600) : {data:[]};
  const urls = new Map((signed.data ?? []).map(item => [item.path,item.signedUrl]));
  return {ingredients:data.ingredients ?? [],meals:meals.map(meal => ({...meal,photoUrl:urls.get(meal.photoPath) ?? meal.photoInline}))};
}
