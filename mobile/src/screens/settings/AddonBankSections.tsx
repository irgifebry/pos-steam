import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { api } from '../../lib/api';
import { digitsOnly, groupNumber, rupiah } from '../../lib/format';
import type { Addon, Bank } from '../../types';
import { useTheme } from '../../theme/ThemeContext';
import { useStyles } from '../../theme/useStyles';
import {
  CrudModal,
  DeleteAction,
  ErrorNotice,
  Field,
  VehicleTabs,
  buildStyles,
  vehicleLabel,
  type VehicleTabKey,
} from './shared';

// ─── Add-on ───────────────────────────────────────────────────────────────────

const emptyAddon = { name: '', price: '', unitLabel: 'pcs', vehicleTypes: ['motor', 'mobil'] as ('motor' | 'mobil')[] };

export function AddonSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const [items, setItems] = useState<Addon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Addon | null>(null);
  const [form, setForm] = useState(emptyAddon);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [vehicleTab, setVehicleTab] = useState<VehicleTabKey>('motor');

  const load = useCallback(async () => {
    try {
      setItems(await api.addons.list());
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat add-on.');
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
    setForm(emptyAddon);
    setFormError('');
    setModalVisible(true);
  }

  function openEdit(item: Addon) {
    setEditing(item);
    setForm({ name: item.name, price: String(item.price), unitLabel: item.unitLabel ?? 'pcs', vehicleTypes: Array.isArray(item.vehicleTypes) ? item.vehicleTypes : [] });
    setFormError('');
    setModalVisible(true);
  }

  function toggleVehicle(v: 'motor' | 'mobil') {
    setForm((f) => ({ ...f, vehicleTypes: f.vehicleTypes.includes(v) ? f.vehicleTypes.filter((x) => x !== v) : [...f.vehicleTypes, v] }));
  }

  async function handleSave() {
    setFormError('');
    const price = Number(form.price);
    if (!form.name.trim()) { setFormError('Nama add-on wajib diisi'); return; }
    if (!Number.isInteger(price) || price <= 0) { setFormError('Harga harus angka bulat lebih dari 0'); return; }
    if (form.vehicleTypes.length === 0) { setFormError('Pilih minimal satu tipe kendaraan'); return; }
    const body = { name: form.name.trim(), price, unitLabel: form.unitLabel.trim() || 'pcs', vehicleTypes: form.vehicleTypes };
    setSaving(true);
    try {
      if (editing) await api.addons.update(editing.id, body);
      else await api.addons.create(body);
      setModalVisible(false);
      await load();
    } catch (e) { setFormError(e instanceof Error ? e.message : 'Gagal menyimpan'); }
    finally { setSaving(false); }
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Add-on <Text style={styles.count}>({items.length})</Text></Text>
        <Pressable accessibilityRole="button" onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color={colors.onBrand} />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {!!error && <ErrorNotice message={error} onRetry={retry} />}
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        error ? null : (
          <View style={styles.emptyState}>
            <Text style={styles.muted}>Belum ada add-on.</Text>
            <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
              <Text style={styles.emptyCtaText}>Tambah add-on</Text>
            </Pressable>
          </View>
        )
      ) : (
        <>
          <VehicleTabs
            value={vehicleTab}
            onChange={setVehicleTab}
            motorCount={items.filter((item) => (item.vehicleTypes ?? []).includes('motor')).length}
            mobilCount={items.filter((item) => (item.vehicleTypes ?? []).includes('mobil')).length}
          />
          {items.some((item) => (item.vehicleTypes ?? []).includes(vehicleTab)) ? (
            <View style={styles.tabRows}>
              {items
                .filter((item) => (item.vehicleTypes ?? []).includes(vehicleTab))
                .map((item) => (
                  <View key={item.id} style={styles.listRow}>
                    <View style={styles.rowDetails}>
                      <Text style={styles.rowTitle}>{item.name}</Text>
                      <View style={styles.badgeGroup}>
                        {(item.vehicleTypes ?? []).map((vt) => (
                          <View key={vt} style={styles.vehicleBadge}>
                            <Text style={styles.vehicleBadgeText}>{vehicleLabel(vt)}</Text>
                          </View>
                        ))}
                      </View>
                      <Text style={styles.price}>{rupiah(item.price)}{item.unitLabel ? ` / ${item.unitLabel}` : ''}</Text>
                    </View>
                    <View style={styles.rowActions}>
                      <Pressable accessibilityRole="button" onPress={() => openEdit(item)} style={[styles.textBtn, styles.textBtnPrimary]}>
                        <Text style={styles.textBtnText}>Ubah</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
            </View>
          ) : (
            <Text style={styles.muted}>Belum ada add-on untuk {vehicleLabel(vehicleTab)}.</Text>
          )}
        </>
      )}
      <CrudModal visible={modalVisible} title={editing ? 'Edit Add-on' : 'Tambah Add-on'} onClose={() => setModalVisible(false)} onSave={() => void handleSave()} saving={saving} error={formError}>
        <Field label="Nama Add-on" styles={styles}>
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} placeholder="Wax Premium" placeholderTextColor={colors.muted} />
        </Field>
        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Field label="Harga (Rp)" styles={styles}>
              <TextInput value={groupNumber(form.price)} onChangeText={(v) => setForm({ ...form, price: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="15.000" placeholderTextColor={colors.muted} />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Satuan" styles={styles}>
              <TextInput value={form.unitLabel} onChangeText={(v) => setForm({ ...form, unitLabel: v })} style={styles.input} placeholder="pcs" placeholderTextColor={colors.muted} />
            </Field>
          </View>
        </View>
        <Field label="Tipe Kendaraan" styles={styles}>
          <View style={styles.segmentRow}>
            {(['motor', 'mobil'] as const).map((v) => (
              <Pressable
                key={v}
                accessibilityRole="button"
                accessibilityState={{ selected: form.vehicleTypes.includes(v) }}
                onPress={() => toggleVehicle(v)}
                style={[styles.segment, form.vehicleTypes.includes(v) && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, form.vehicleTypes.includes(v) && styles.segmentTextActive]}>{v === 'motor' ? 'Motor' : 'Mobil'}</Text>
              </Pressable>
            ))}
          </View>
        </Field>
        {editing && (
          <DeleteAction
            label="Hapus add-on"
            styles={styles}
            onDelete={async () => {
              await api.addons.delete(editing.id);
              setModalVisible(false);
              await load();
            }}
          />
        )}
      </CrudModal>
    </View>
  );
}

// ─── Rekening Bank ────────────────────────────────────────────────────────────

const emptyBank = { name: '', accountNumber: '', accountName: '' };

export function BankSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const [items, setItems] = useState<Bank[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Bank | null>(null);
  const [form, setForm] = useState(emptyBank);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItems(await api.banks.list(true));
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat rekening bank.');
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
    setForm(emptyBank);
    setFormError('');
    setModalVisible(true);
  }

  function openEdit(item: Bank) {
    setEditing(item);
    setForm({ name: item.name, accountNumber: item.accountNumber, accountName: item.accountName });
    setFormError('');
    setModalVisible(true);
  }

  async function toggleActive(item: Bank) {
    setTogglingId(item.id);
    try {
      // Update state langsung dari respons agar badge/tombol berubah instan,
      // tanpa menunggu reload daftar (yang bisa tertunda/menampilkan data lama).
      const updated = await api.banks.update(item.id, { active: !item.active });
      setItems((prev) => prev.map((bank) => (bank.id === item.id ? { ...bank, ...updated } : bank)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal mengubah status rekening.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleSave() {
    setFormError('');
    if (!form.name.trim()) { setFormError('Nama bank wajib diisi'); return; }
    if (!form.accountNumber.trim()) { setFormError('Nomor rekening wajib diisi'); return; }
    if (!form.accountName.trim()) { setFormError('Nama pemilik wajib diisi'); return; }
    const body = { name: form.name.trim(), accountNumber: form.accountNumber.trim(), accountName: form.accountName.trim() };
    setSaving(true);
    try {
      if (editing) {
        const updated = await api.banks.update(editing.id, body);
        setItems((prev) => prev.map((bank) => (bank.id === editing.id ? { ...bank, ...updated } : bank)));
      } else {
        const created = await api.banks.create(body);
        setItems((prev) => [...prev, created]);
      }
      setModalVisible(false);
    } catch (e) { setFormError(e instanceof Error ? e.message : 'Gagal menyimpan'); }
    finally { setSaving(false); }
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Rekening Transfer <Text style={styles.count}>({items.length})</Text></Text>
        <Pressable accessibilityRole="button" onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color={colors.onBrand} />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {!!error && <ErrorNotice message={error} onRetry={retry} />}
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        error ? null : (
          <View style={styles.emptyState}>
            <Text style={styles.muted}>Belum ada rekening terdaftar.</Text>
            <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
              <Text style={styles.emptyCtaText}>Tambah rekening terdaftar</Text>
            </Pressable>
          </View>
        )
      ) : items.map((item) => (
        <View key={item.id} style={styles.listRow}>
          <View style={styles.rowDetails}>
            <View style={styles.badgeGroup}>
              <Text style={styles.rowTitle}>{item.name}</Text>
              {!item.active && (
                <View style={styles.inactiveBadge}>
                  <Text style={styles.inactiveBadgeText}>Nonaktif</Text>
                </View>
              )}
            </View>
            <Text selectable style={styles.accountNumber}>{item.accountNumber}</Text>
            <Text style={styles.muted}>a.n. {item.accountName}</Text>
          </View>
          <View style={styles.rowActions}>
            <Pressable accessibilityRole="button" onPress={() => openEdit(item)} style={[styles.textBtn, styles.textBtnPrimary]}>
              <Text style={styles.textBtnText}>Ubah</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: togglingId === item.id }}
              disabled={togglingId === item.id}
              onPress={() => void toggleActive(item)}
              style={[styles.textBtn, item.active ? styles.textBtnWarning : styles.textBtnDanger, togglingId === item.id && styles.disabled]}
            >
              <Text style={item.active ? styles.textBtnTextWarning : styles.textBtnTextDanger}>
                {togglingId === item.id ? 'Menyimpan…' : item.active ? 'Nonaktifkan' : 'Aktifkan'}
              </Text>
            </Pressable>
          </View>
        </View>
      ))}
      <CrudModal visible={modalVisible} title={editing ? 'Edit Rekening' : 'Tambah Rekening'} onClose={() => setModalVisible(false)} onSave={() => void handleSave()} saving={saving} error={formError}>
        <Field label="Nama Bank" styles={styles}>
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} placeholder="BCA" placeholderTextColor={colors.muted} />
        </Field>
        <Field label="Nomor Rekening" styles={styles}>
          <TextInput value={form.accountNumber} onChangeText={(v) => setForm({ ...form, accountNumber: v })} style={styles.input} keyboardType="number-pad" />
        </Field>
        <Field label="Nama Pemilik (a.n.)" styles={styles}>
          <TextInput value={form.accountName} onChangeText={(v) => setForm({ ...form, accountName: v })} style={styles.input} />
        </Field>
        {editing && (
          <DeleteAction
            label="Hapus rekening"
            styles={styles}
            onDelete={async () => {
              await api.banks.delete(editing.id);
              setModalVisible(false);
              await load();
            }}
          />
        )}
      </CrudModal>
    </View>
  );
}
