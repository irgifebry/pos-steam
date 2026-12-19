import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { api } from '../../lib/api';
import { EMAIL_PATTERN } from '../../lib/format';
import type { Role, User } from '../../types';
import { useTheme } from '../../theme/ThemeContext';
import { useStyles } from '../../theme/useStyles';
import { CrudModal, DeleteAction, ErrorNotice, Field, buildStyles, roleName } from './shared';

// ─── Pengguna ─────────────────────────────────────────────────────────────────

const emptyUser = { name: '', email: '', role: 'admin' as Role, phone: '', password: '' };

export function PenggunaSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const [items, setItems] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState(emptyUser);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [pinTarget, setPinTarget] = useState<User | null>(null);
  const [newPin, setNewPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinError, setPinError] = useState('');
  const [pinNotice, setPinNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setItems(await api.users.list(false));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat pengguna.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const retry = () => {
    setLoading(true);
    void load();
  };

  function openAdd() {
    setEditing(null);
    setForm(emptyUser);
    setFormError('');
    setModalVisible(true);
  }

  function openEdit(item: User) {
    setEditing(item);
    // Role asli dipertahankan; form hanya menampilkannya (read-only), bukan menimpanya.
    setForm({ name: item.name, email: item.email, role: item.role, phone: item.phone ?? '', password: '' });
    setFormError('');
    setModalVisible(true);
  }

  async function handleSave() {
    setFormError('');
    if (!form.name.trim()) { setFormError('Nama wajib diisi'); return; }
    if (!form.email.trim() || !EMAIL_PATTERN.test(form.email.trim())) { setFormError('Email tidak valid'); return; }
    if (!editing && form.password.length < 6) { setFormError('PIN minimal 6 karakter'); return; }
    setSaving(true);
    try {
      if (editing) {
        await api.users.update(editing.id, { name: form.name.trim(), email: form.email.trim(), role: form.role, phone: form.phone.trim() });
      } else {
        await api.users.create({ name: form.name.trim(), email: form.email.trim(), role: form.role, phone: form.phone.trim(), password: form.password, active: true });
      }
      setModalVisible(false);
      await load();
    } catch (e) { setFormError(e instanceof Error ? e.message : 'Gagal menyimpan'); }
    finally { setSaving(false); }
  }

  async function handleResetPin() {
    if (!pinTarget) return;
    setPinError('');
    if (newPin.length < 6) { setPinError('PIN minimal 6 karakter'); return; }
    setPinSaving(true);
    try {
      await api.users.resetPin(pinTarget.id, newPin);
      setPinNotice(`PIN ${pinTarget.name} berhasil direset.`);
      setPinTarget(null);
      setNewPin('');
    } catch (e) { setPinError(e instanceof Error ? e.message : 'Gagal reset PIN'); }
    finally { setPinSaving(false); }
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Pengguna <Text style={styles.count}>({items.length})</Text></Text>
        <Pressable accessibilityRole="button" onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color={colors.onBrand} />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {!!error && <ErrorNotice message={error} onRetry={retry} />}
      {!!pinNotice && <Text style={styles.successText}>{pinNotice}</Text>}
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        error ? null : (
          <View style={styles.emptyState}>
            <Text style={styles.muted}>Belum ada pengguna.</Text>
            <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
              <Text style={styles.emptyCtaText}>Tambah pengguna</Text>
            </Pressable>
          </View>
        )
      ) : items.map((item) => (
        <View key={item.id} style={styles.listRow}>
          <View style={styles.rowDetails}>
            <Text style={styles.rowTitle}>{item.name}</Text>
            <View style={styles.badgeGroup}>
              <View style={styles.vehicleBadge}>
                <Text style={styles.vehicleBadgeText}>{roleName(item.role ?? '')}</Text>
              </View>
            </View>
            <Text selectable style={styles.muted}>{item.email}</Text>
            {!!item.phone && <Text style={styles.muted}>{item.phone}</Text>}
          </View>
          <View style={styles.rowActions}>
            <Pressable accessibilityRole="button" onPress={() => openEdit(item)} style={[styles.textBtn, styles.textBtnPrimary]}>
              <Text style={styles.textBtnText}>Ubah</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => { setPinTarget(item); setNewPin(''); setPinError(''); setPinNotice(''); }} style={[styles.textBtn, styles.textBtnWarning]}>
              <Text style={styles.textBtnTextWarning}>Reset PIN</Text>
            </Pressable>
          </View>
        </View>
      ))}

      <CrudModal visible={modalVisible} title={editing ? 'Edit Pengguna' : 'Tambah Pengguna'} onClose={() => setModalVisible(false)} onSave={() => void handleSave()} saving={saving} error={formError}>
        <Field label="Nama" styles={styles}>
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} />
        </Field>
        <Field label="Email" styles={styles}>
          <TextInput value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} style={styles.input} keyboardType="email-address" autoCapitalize="none" />
        </Field>
        <Field label="Telepon" styles={styles}>
          <TextInput value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} style={styles.input} keyboardType="phone-pad" />
        </Field>
        {editing ? (
          <Field label="Role" styles={styles}>
            <Text style={styles.muted}>{roleName(editing.role)} · tidak dapat diubah</Text>
          </Field>
        ) : (
          <Field label="Role" styles={styles}>
            <Text style={styles.muted}>{roleName(form.role)}</Text>
          </Field>
        )}
        {!editing && (
          <Field label="PIN (min. 6 karakter)" styles={styles}>
            <TextInput value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} style={styles.input} secureTextEntry keyboardType="numeric" />
          </Field>
        )}
        {editing && editing.role !== 'admin' && (
          <DeleteAction
            label="Hapus pengguna"
            styles={styles}
            onDelete={async () => {
              await api.users.setActive(editing.id, false);
              setModalVisible(false);
              await load();
            }}
          />
        )}
      </CrudModal>

      <CrudModal
        visible={Boolean(pinTarget)}
        title="Reset PIN"
        onClose={() => setPinTarget(null)}
        onSave={() => void handleResetPin()}
        saving={pinSaving}
        error={pinError}
      >
        {pinTarget && (
          <Text style={styles.muted}>
            Reset PIN untuk <Text style={{ fontWeight: '800', color: colors.ink }}>{pinTarget.name}</Text>
          </Text>
        )}
        <Field label="PIN Baru (min. 6 karakter)" styles={styles}>
          <TextInput value={newPin} onChangeText={setNewPin} style={styles.input} secureTextEntry keyboardType="numeric" />
        </Field>
      </CrudModal>
    </View>
  );
}
