import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Plus, X } from 'lucide-react-native';
import { useConfirmDialog, type ConfirmOptions } from '../../components/ConfirmDialog';
import { api } from '../../lib/api';
import type { Addon, Bank, ServicePackage, User } from '../../types';
import { useTheme } from '../../theme/ThemeContext';
import { useStyles } from '../../theme/useStyles';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Palette } from '../../theme/palettes';

const rupiah = (amount: number) => `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(amount)}`;
const digitsOnly = (value: string) => value.replace(/\D/g, '');
const groupNumber = (value: string) => digitsOnly(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const roleName = (role: string) => (role === 'admin' ? 'Admin' : role);
const vehicleLabel = (vehicleType: string) => (vehicleType === 'mobil' ? 'Mobil' : 'Motor');

// ─── Modal generik ────────────────────────────────────────────────────────────

function CrudModal({
  visible,
  title,
  onClose,
  onSave,
  saving,
  error,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
  error: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.modalOverlay, { paddingBottom: insets.bottom }]} behavior="padding">
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Pressable onPress={onClose} style={styles.modalClose}>
              <X size={16} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalBody}>
            {children}
            {!!error && <Text style={styles.formError}>{error}</Text>}
            <Pressable
              accessibilityRole="button"
              disabled={saving}
              onPress={onSave}
              style={[styles.saveBtn, saving && styles.disabled]}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Simpan</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeConfirmDelete(confirm: (options: ConfirmOptions) => void) {
  return (label: string, onConfirm: () => Promise<void>) => {
    confirm({
      title: `Hapus ${label}?`,
      message: 'Data yang dihapus tidak bisa dikembalikan.',
      confirmLabel: 'Hapus',
      cancelLabel: 'Batal',
      destructive: true,
      onConfirm,
    });
  };
}

// ─── Tab kendaraan ────────────────────────────────────────────────────────────

type VehicleTabKey = 'motor' | 'mobil';

function VehicleTabs({
  value,
  onChange,
  motorCount,
  mobilCount,
}: {
  value: VehicleTabKey;
  onChange: (value: VehicleTabKey) => void;
  motorCount: number;
  mobilCount: number;
}) {
  const styles = useStyles(buildStyles);
  const tabs = [
    { key: 'motor' as const, label: 'Motor', count: motorCount },
    { key: 'mobil' as const, label: 'Mobil', count: mobilCount },
  ];
  return (
    <View style={styles.vehicleTabs}>
      {tabs.map((tab) => (
        <Pressable
          key={tab.key}
          accessibilityRole="button"
          onPress={() => onChange(tab.key)}
          style={[styles.vehicleTab, value === tab.key && styles.vehicleTabActive]}
        >
          <Text style={[styles.vehicleTabText, value === tab.key && styles.vehicleTabTextActive]}>
            {tab.label} · {tab.count}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// ─── Paket Layanan ────────────────────────────────────────────────────────────

const emptyPaket = { name: '', vehicleType: 'motor' as 'motor' | 'mobil', price: '', royaltyPrice: '', ojolPrice: '', description: '', sortOrder: '0' };

export function PaketSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const [items, setItems] = useState<ServicePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<ServicePackage | null>(null);
  const [form, setForm] = useState(emptyPaket);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [vehicleTab, setVehicleTab] = useState<VehicleTabKey>('motor');
  const { confirm, dialog } = useConfirmDialog();
  const confirmDelete = makeConfirmDelete(confirm);

  const load = useCallback(async () => {
    try {
      const rows = await api.packages.list();
      setItems(rows);
    } catch { setItems([]); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function openAdd() {
    setEditing(null);
    setForm(emptyPaket);
    setFormError('');
    setModalVisible(true);
  }

  function openEdit(item: ServicePackage) {
    setEditing(item);
    setForm({
      name: item.name,
      vehicleType: item.vehicleType,
      price: String(item.price),
      royaltyPrice: item.royaltyPrice == null ? '' : String(item.royaltyPrice),
      ojolPrice: item.ojolPrice == null ? '' : String(item.ojolPrice),
      description: item.description ?? '',
      sortOrder: String(item.sortOrder ?? 0),
    });
    setFormError('');
    setModalVisible(true);
  }

  async function handleSave() {
    setFormError('');
    const price = Number(form.price);
    const sort = Number(form.sortOrder);
    if (!form.name.trim()) { setFormError('Nama paket wajib diisi'); return; }
    if (!Number.isInteger(price) || price <= 0) { setFormError('Harga harus angka bulat lebih dari 0'); return; }
    const royaltyPrice = form.royaltyPrice.trim() === '' ? null : Number(form.royaltyPrice);
    if (royaltyPrice !== null && (!Number.isInteger(royaltyPrice) || royaltyPrice < 0)) {
      setFormError('Harga ROYALTY harus angka bulat atau kosong');
      return;
    }
    const ojolPrice = form.ojolPrice.trim() === '' ? null : Number(form.ojolPrice);
    if (ojolPrice !== null && (!Number.isInteger(ojolPrice) || ojolPrice < 0)) {
      setFormError('Harga OJOL harus angka bulat atau kosong');
      return;
    }
    const body = { name: form.name.trim(), vehicleType: form.vehicleType, price, royaltyPrice, ojolPrice, description: form.description.trim(), sortOrder: sort };
    setSaving(true);
    try {
      if (editing) await api.packages.update(editing.id, body);
      else await api.packages.create(body);
      setModalVisible(false);
      await load();
    } catch (e) { setFormError(e instanceof Error ? e.message : 'Gagal menyimpan'); }
    finally { setSaving(false); }
  }

  const renderRow = (item: ServicePackage) => (
    <View key={item.id} style={styles.listRow}>
      <View style={styles.rowDetails}>
        <Text style={styles.rowTitle}>{item.name}</Text>
        <View style={styles.badgeGroup}>
        </View>
        <Text style={styles.price}>{rupiah(item.price)}</Text>
      </View>
      <View style={styles.rowActions}>
        <Pressable accessibilityRole="button" onPress={() => openEdit(item)} style={[styles.textBtn, styles.textBtnPrimary]}>
          <Text style={styles.textBtnText}>Ubah</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Paket Layanan <Text style={styles.count}>({items.length})</Text></Text>
        <Pressable onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color="#fff" />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.muted}>Belum ada paket layanan. Tambahkan paket lewat menu Paket Layanan.</Text>
          <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
            <Text style={styles.emptyCtaText}>Tambah paket layanan</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <VehicleTabs
            value={vehicleTab}
            onChange={setVehicleTab}
            motorCount={items.filter((item) => item.vehicleType === 'motor').length}
            mobilCount={items.filter((item) => item.vehicleType === 'mobil').length}
          />
          <View style={styles.tabRows}>
            {items.filter((item) => item.vehicleType === vehicleTab).map(renderRow)}
          </View>
        </>
      )}
      <CrudModal visible={modalVisible} title={editing ? 'Edit Paket' : 'Tambah Paket'} onClose={() => setModalVisible(false)} onSave={() => void handleSave()} saving={saving} error={formError}>
        <Field label="Nama Paket">
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} placeholder="Cuci Motor Reguler" placeholderTextColor={colors.lightMuted} />
        </Field>
        <Field label="Tipe Kendaraan">
          <View style={styles.segmentRow}>
            {(['motor', 'mobil'] as const).map((v) => (
              <Pressable key={v} onPress={() => setForm({ ...form, vehicleType: v })} style={[styles.segment, form.vehicleType === v && styles.segmentActive]}>
                <Text style={[styles.segmentText, form.vehicleType === v && styles.segmentTextActive]}>{v === 'motor' ? 'Motor' : 'Mobil'}</Text>
              </Pressable>
            ))}
          </View>
        </Field>
        <Field label="Harga (Rp)">
          <TextInput value={groupNumber(form.price)} onChangeText={(v) => setForm({ ...form, price: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="25.000" placeholderTextColor={colors.lightMuted} />
        </Field>
        <Field label="Harga ROYALTY (Rp)">
          <TextInput value={groupNumber(form.royaltyPrice)} onChangeText={(v) => setForm({ ...form, royaltyPrice: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="Kosongkan jika tidak ada" placeholderTextColor={colors.lightMuted} />
          <Text style={styles.royaltyFormHint}>Harga khusus pelanggan ROYALTY. Paket Reguler tetap gratis.</Text>
        </Field>
        <Field label="Harga OJOL (Rp)">
          <TextInput value={groupNumber(form.ojolPrice)} onChangeText={(v) => setForm({ ...form, ojolPrice: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="Kosongkan jika tidak ada" placeholderTextColor={colors.lightMuted} />
          <Text style={styles.royaltyFormHint}>Harga khusus pengemudi ojol. Kosongkan untuk memakai harga normal.</Text>
        </Field>
        <Field label="Deskripsi (opsional)">
          <TextInput value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} style={styles.input} placeholder="Opsional" placeholderTextColor={colors.lightMuted} />
        </Field>
        {editing && (
          <Pressable accessibilityRole="button" style={styles.deleteBtn} onPress={() => confirmDelete('paket', async () => {
            await api.packages.delete(editing.id);
            setModalVisible(false);
            await load();
          })}>
            <Text style={styles.deleteBtnText}>Hapus paket</Text>
          </Pressable>
        )}
      </CrudModal>
      {dialog}
    </View>
  );
}

// ─── Harga khusus (ROYALTY / OJOL) ───────────────────────────────────────────

type SpecialPriceField = 'royaltyPrice' | 'ojolPrice';

const specialPriceConfig: Record<SpecialPriceField, { title: string; label: string; banner: string }> = {
  royaltyPrice: {
    title: 'Harga ROYALTY',
    label: 'Harga ROYALTY (Rp)',
    banner: 'Paket Reguler gratis, paket lain sesuai harga ROYALTY, add-on tetap bayar penuh.',
  },
  ojolPrice: {
    title: 'Harga OJOL',
    label: 'Harga OJOL (Rp)',
    banner: 'Harga khusus ojol dipakai jika tersedia, jika kosong pakai harga normal. Hanya untuk motor. Add-on tetap bayar penuh.',
  },
};

function SpecialPriceSection({ field }: { field: SpecialPriceField }) {
  const config = specialPriceConfig[field];
  // OJOL hanya berlaku untuk motor, jadi halaman ini tidak menampilkan paket mobil.
  const motorOnly = field === 'ojolPrice';
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const [items, setItems] = useState<ServicePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [vehicleTab, setVehicleTab] = useState<VehicleTabKey>('motor');
  const [editing, setEditing] = useState<ServicePackage | null>(null);
  const [draftPrice, setDraftPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    try {
      const rows = await api.packages.list();
      setItems(motorOnly ? rows.filter((item) => item.vehicleType === 'motor') : rows);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [motorOnly]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function openEdit(item: ServicePackage) {
    setEditing(item);
    setDraftPrice(item[field] == null ? '' : String(item[field]));
    setFormError('');
  }

  async function handleSave() {
    if (!editing) return;
    setFormError('');
    const raw = draftPrice.trim();
    if (raw !== '') {
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 0) {
        setFormError('Harga harus angka bulat atau kosong');
        return;
      }
    }
    const value = raw === '' ? null : Number(raw);
    const body: Partial<ServicePackage> = field === 'royaltyPrice' ? { royaltyPrice: value } : { ojolPrice: value };
    setSaving(true);
    try {
      await api.packages.update(editing.id, body);
      setEditing(null);
      await load();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{config.title} <Text style={styles.count}>({items.length})</Text></Text>
      </View>
      <View style={styles.banner}>
        <Text style={styles.bannerText}>{config.banner}</Text>
      </View>
      {loading ? (
        <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} />
      ) : items.length === 0 ? (
        <Text style={styles.muted}>{motorOnly ? 'Belum ada paket motor.' : 'Belum ada paket layanan.'}</Text>
      ) : (
        <>
          {!motorOnly && (
            <VehicleTabs
              value={vehicleTab}
              onChange={setVehicleTab}
              motorCount={items.filter((item) => item.vehicleType === 'motor').length}
              mobilCount={items.filter((item) => item.vehicleType === 'mobil').length}
            />
          )}
          <View style={styles.summaryList}>
            {items.filter((item) => motorOnly || item.vehicleType === vehicleTab).map((item) => {
              const special = item[field];
              return (
                <View key={item.id} style={styles.summaryRow}>
                  <View style={styles.summaryCopy}>
                    <Text numberOfLines={1} style={styles.summaryTitle}>{item.name}</Text>
                    <Text style={styles.summaryMeta}>Harga Normal {rupiah(item.price)}</Text>
                  </View>
                  <View style={styles.summaryAction}>
                    <Text numberOfLines={1} style={special == null ? styles.summaryValueEmpty : styles.summaryValue}>
                      {special == null ? 'Belum diatur' : rupiah(special)}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => openEdit(item)}
                      style={[styles.textBtn, styles.textBtnPrimary]}
                    >
                      <Text style={styles.textBtnText}>Ubah</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}
      <CrudModal
        visible={Boolean(editing)}
        title={config.title}
        onClose={() => setEditing(null)}
        onSave={() => void handleSave()}
        saving={saving}
        error={formError}
      >
        <Field label={config.label}>
          <TextInput
            value={groupNumber(draftPrice)}
            onChangeText={(v) => { setDraftPrice(digitsOnly(v)); setFormError(''); }}
            style={styles.input}
            keyboardType="number-pad"
            placeholder="Kosongkan untuk harga normal" placeholderTextColor={colors.lightMuted}
          />
          <Text style={styles.royaltyFormHint}>Kosongkan jika tidak ada harga khusus.</Text>
        </Field>
      </CrudModal>
    </View>
  );
}

export function RoyaltySection() {
  return <SpecialPriceSection field="royaltyPrice" />;
}

export function OjolSection() {
  return <SpecialPriceSection field="ojolPrice" />;
}

// ─── Add-on ───────────────────────────────────────────────────────────────────

const emptyAddon = { name: '', price: '', unitLabel: 'pcs', vehicleTypes: ['motor', 'mobil'] as ('motor' | 'mobil')[] };

export function AddonSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const [items, setItems] = useState<Addon[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Addon | null>(null);
  const [form, setForm] = useState(emptyAddon);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [vehicleTab, setVehicleTab] = useState<VehicleTabKey>('motor');
  const { confirm, dialog } = useConfirmDialog();
  const confirmDelete = makeConfirmDelete(confirm);

  const load = useCallback(async () => {
    try { setItems(await api.addons.list()); }
    catch { setItems([]); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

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
        <Pressable onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color="#fff" />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.muted}>Belum ada add-on.</Text>
          <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
            <Text style={styles.emptyCtaText}>Tambah add-on</Text>
          </Pressable>
        </View>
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
        <Field label="Nama Add-on">
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} placeholder="Wax Premium" placeholderTextColor={colors.lightMuted} />
        </Field>
        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Field label="Harga (Rp)">
              <TextInput value={groupNumber(form.price)} onChangeText={(v) => setForm({ ...form, price: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="15.000" placeholderTextColor={colors.lightMuted} />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Satuan">
              <TextInput value={form.unitLabel} onChangeText={(v) => setForm({ ...form, unitLabel: v })} style={styles.input} placeholder="pcs" placeholderTextColor={colors.lightMuted} />
            </Field>
          </View>
        </View>
        <Field label="Tipe Kendaraan">
          <View style={styles.segmentRow}>
            {(['motor', 'mobil'] as const).map((v) => (
              <Pressable key={v} onPress={() => toggleVehicle(v)} style={[styles.segment, form.vehicleTypes.includes(v) && styles.segmentActive]}>
                <Text style={[styles.segmentText, form.vehicleTypes.includes(v) && styles.segmentTextActive]}>{v === 'motor' ? 'Motor' : 'Mobil'}</Text>
              </Pressable>
            ))}
          </View>
        </Field>
        {editing && (
          <Pressable accessibilityRole="button" style={styles.deleteBtn} onPress={() => confirmDelete('add-on', async () => {
            await api.addons.delete(editing.id);
            setModalVisible(false);
            await load();
          })}>
            <Text style={styles.deleteBtnText}>Hapus add-on</Text>
          </Pressable>
        )}
      </CrudModal>
      {dialog}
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
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<Bank | null>(null);
  const [form, setForm] = useState(emptyBank);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const { confirm, dialog } = useConfirmDialog();
  const confirmDelete = makeConfirmDelete(confirm);

  const load = useCallback(async () => {
    try { setItems(await api.banks.list(true)); }
    catch { setItems([]); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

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

  async function handleSave() {
    setFormError('');
    if (!form.name.trim()) { setFormError('Nama bank wajib diisi'); return; }
    if (!form.accountNumber.trim()) { setFormError('Nomor rekening wajib diisi'); return; }
    if (!form.accountName.trim()) { setFormError('Nama pemilik wajib diisi'); return; }
    const body = { name: form.name.trim(), accountNumber: form.accountNumber.trim(), accountName: form.accountName.trim() };
    setSaving(true);
    try {
      if (editing) await api.banks.update(editing.id, body);
      else await api.banks.create(body);
      setModalVisible(false);
      await load();
    } catch (e) { setFormError(e instanceof Error ? e.message : 'Gagal menyimpan'); }
    finally { setSaving(false); }
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Rekening Transfer <Text style={styles.count}>({items.length})</Text></Text>
        <Pressable onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color="#fff" />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.muted}>Belum ada rekening terdaftar.</Text>
          <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
            <Text style={styles.emptyCtaText}>Tambah rekening terdaftar</Text>
          </Pressable>
        </View>
      ) : items.map((item) => (
        <View key={item.id} style={styles.listRow}>
          <View style={styles.rowDetails}>
            <Text style={styles.rowTitle}>{item.name}</Text>
            <Text selectable style={styles.accountNumber}>{item.accountNumber}</Text>
            <Text style={styles.muted}>a.n. {item.accountName}</Text>
          </View>
          <View style={styles.rowActions}>
            <Pressable accessibilityRole="button" onPress={() => openEdit(item)} style={[styles.textBtn, styles.textBtnPrimary]}>
              <Text style={styles.textBtnText}>Ubah</Text>
            </Pressable>
          </View>
        </View>
      ))}
      <CrudModal visible={modalVisible} title={editing ? 'Edit Rekening' : 'Tambah Rekening'} onClose={() => setModalVisible(false)} onSave={() => void handleSave()} saving={saving} error={formError}>
        <Field label="Nama Bank">
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} placeholder="BCA" placeholderTextColor={colors.lightMuted} />
        </Field>
        <Field label="Nomor Rekening">
          <TextInput value={form.accountNumber} onChangeText={(v) => setForm({ ...form, accountNumber: v })} style={styles.input} keyboardType="number-pad" />
        </Field>
        <Field label="Nama Pemilik (a.n.)">
          <TextInput value={form.accountName} onChangeText={(v) => setForm({ ...form, accountName: v })} style={styles.input} />
        </Field>
        {editing && (
          <Pressable accessibilityRole="button" style={styles.deleteBtn} onPress={() => confirmDelete('rekening', async () => {
            await api.banks.delete(editing.id);
            setModalVisible(false);
            await load();
          })}>
            <Text style={styles.deleteBtnText}>Hapus rekening</Text>
          </Pressable>
        )}
      </CrudModal>
      {dialog}
    </View>
  );
}

// ─── Pengguna ─────────────────────────────────────────────────────────────────

const emptyUser = { name: '', email: '', role: 'admin' as const, phone: '', password: '' };

export function PenggunaSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState(emptyUser);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [pinTarget, setPinTarget] = useState<User | null>(null);
  const [newPin, setNewPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinError, setPinError] = useState('');
  const { confirm, dialog } = useConfirmDialog();
  const confirmDelete = makeConfirmDelete(confirm);

  const load = useCallback(async () => {
    try { setItems(await api.users.list(false)); }
    catch { setItems([]); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function openAdd() {
    setEditing(null);
    setForm(emptyUser);
    setFormError('');
    setModalVisible(true);
  }

  function openEdit(item: User) {
    setEditing(item);
    setForm({ name: item.name, email: item.email, role: 'admin', phone: item.phone ?? '', password: '' });
    setFormError('');
    setModalVisible(true);
  }

  async function handleSave() {
    setFormError('');
    if (!form.name.trim()) { setFormError('Nama wajib diisi'); return; }
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) { setFormError('Email tidak valid'); return; }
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
      setPinTarget(null);
      setNewPin('');
    } catch (e) { setPinError(e instanceof Error ? e.message : 'Gagal reset PIN'); }
    finally { setPinSaving(false); }
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Pengguna <Text style={styles.count}>({items.length})</Text></Text>
        <Pressable onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color="#fff" />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.muted}>Belum ada pengguna.</Text>
          <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
            <Text style={styles.emptyCtaText}>Tambah pengguna</Text>
          </Pressable>
        </View>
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
            <Pressable accessibilityRole="button" onPress={() => { setPinTarget(item); setNewPin(''); setPinError(''); }} style={[styles.textBtn, styles.textBtnWarning]}>
              <Text style={styles.textBtnTextWarning}>Reset PIN</Text>
            </Pressable>
          </View>
        </View>
      ))}

      <CrudModal visible={modalVisible} title={editing ? 'Edit Pengguna' : 'Tambah Pengguna'} onClose={() => setModalVisible(false)} onSave={() => void handleSave()} saving={saving} error={formError}>
        <Field label="Nama">
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} />
        </Field>
        <Field label="Email">
          <TextInput value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} style={styles.input} keyboardType="email-address" autoCapitalize="none" />
        </Field>
        <Field label="Telepon">
          <TextInput value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} style={styles.input} keyboardType="phone-pad" />
        </Field>
        {!editing && (
          <Field label="PIN (min. 6 karakter)">
            <TextInput value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} style={styles.input} secureTextEntry keyboardType="numeric" />
          </Field>
        )}
        {editing && editing.role !== 'admin' && (
          <Pressable accessibilityRole="button" style={styles.deleteBtn} onPress={() => confirmDelete('pengguna', async () => {
            await api.users.setActive(editing.id, false);
            setModalVisible(false);
            await load();
          })}>
            <Text style={styles.deleteBtnText}>Hapus pengguna</Text>
          </Pressable>
        )}
      </CrudModal>

      {/* Reset PIN modal */}
      <Modal visible={Boolean(pinTarget)} transparent animationType="slide" onRequestClose={() => setPinTarget(null)}>
        <KeyboardAvoidingView style={[styles.modalOverlay, { paddingBottom: insets.bottom }]} behavior="padding">
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reset PIN</Text>
              <Pressable onPress={() => setPinTarget(null)} style={styles.modalClose}>
                <X size={16} color={colors.muted} />
              </Pressable>
            </View>
            <View style={styles.modalBody}>
              {pinTarget && <Text style={styles.muted}>Reset PIN untuk <Text style={{ fontWeight: '800', color: colors.ink }}>{pinTarget.name}</Text></Text>}
              <Field label="PIN Baru (min. 6 karakter)">
                <TextInput value={newPin} onChangeText={setNewPin} style={styles.input} secureTextEntry keyboardType="numeric" />
              </Field>
              {!!pinError && <Text style={styles.formError}>{pinError}</Text>}
              <Pressable disabled={pinSaving} onPress={() => void handleResetPin()} style={[styles.saveBtn, pinSaving && styles.disabled]}>
                {pinSaving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnText}>Simpan PIN</Text>}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      {dialog}
    </View>
  );
}

// ─── Helper kecil ─────────────────────────────────────────────────────────────

function Field({ label, children }: React.PropsWithChildren<{ label: string }>) {
  const styles = useStyles(buildStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.bg },
    content: { padding: 16, gap: 13, flexGrow: 1 },
    eyebrow: { color: colors.brandDark, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
    title: { color: colors.ink, fontSize: 24, fontWeight: '800' },
    subtitle: { color: colors.muted, fontSize: 13, marginTop: -2 },
    profileCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 16 },
    avatar: { width: 46, height: 46, borderRadius: 15, backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: colors.brandDark, fontSize: 19, fontWeight: '800' },
    profileDetails: { flex: 1, gap: 3 },
    profileName: { color: colors.ink, fontSize: 15, fontWeight: '800' },
    profileEmail: { color: colors.muted, fontSize: 12 },
    profileMeta: { color: colors.brandDark, fontSize: 11, fontWeight: '700' },
    section: { gap: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 16 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
    count: { color: colors.muted, fontSize: 12 },
    vehicleTabs: { flexDirection: 'row', gap: 8, marginTop: 10 },
    vehicleTab: {
      flex: 1,
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    vehicleTabActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
    vehicleTabText: { color: colors.muted, fontSize: 12.5, fontWeight: '800' },
    vehicleTabTextActive: { color: colors.brandDark },
    tabRows: { gap: 8, marginTop: 10 },
    addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.brand, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
    addBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
    field: { gap: 6 },
    label: { color: colors.ink, fontSize: 12, fontWeight: '700' },
    input: { minHeight: 46, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 10, paddingHorizontal: 12, color: colors.ink, backgroundColor: colors.surface, fontSize: 14 },
    listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 9, borderTopWidth: 1, borderTopColor: colors.bg, paddingTop: 10 },
    rowDetails: { flex: 1, gap: 4 },
    rowActions: { gap: 6 },
    rowTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    price: { color: colors.brandDark, fontSize: 12, fontWeight: '700' },
    accountNumber: { color: colors.ink, fontSize: 13, fontWeight: '700' },
    badgeGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
    badge: { alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
    badgeText: { fontSize: 10, fontWeight: '800' },
    vehicleBadge: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line },
    vehicleBadgeText: { color: colors.brandDark, fontSize: 10, fontWeight: '800' },
    textBtn: { minHeight: 34, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    textBtnPrimary: { borderColor: colors.brandSoft, backgroundColor: colors.brandSoft },
    textBtnWarning: { borderColor: colors.warningSoft, backgroundColor: colors.warningSoft },
    textBtnText: { fontSize: 12, fontWeight: '800', color: colors.brandDark },
    textBtnTextWarning: { fontSize: 12, fontWeight: '800', color: colors.warningDark },
    deleteBtn: {
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.dangerSoft,
      backgroundColor: colors.dangerSoft,
    },
    deleteBtnText: { color: colors.dangerDark, fontSize: 13, fontWeight: '800' },
    summaryList: { marginTop: 8 },
    summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.line },
    summaryCopy: { flex: 1, gap: 3 },
    summaryTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    summaryMeta: { color: colors.muted, fontSize: 11 },
    summaryAction: { alignItems: 'flex-end', gap: 6 },
    summaryValue: { color: colors.brandDark, fontSize: 13, fontWeight: '800' },
    summaryValueEmpty: { color: colors.lightMuted, fontSize: 12, fontWeight: '600' },
    royaltyFormHint: { color: colors.muted, fontSize: 11, lineHeight: 15 },
    banner: { backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12 },
    bannerText: { color: colors.brandDeep, fontSize: 12, lineHeight: 17 },
    specialInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 6 },
    specialInputWrap: { flex: 1, gap: 5 },
    specialInput: { minHeight: 42, fontSize: 13 },
    specialSaveBtn: { minHeight: 42 },
    specialHint: { color: colors.muted, fontSize: 11, lineHeight: 15 },
    rowActions2: { flexDirection: 'row', gap: 6 },
    saveBtn: { minHeight: 46, backgroundColor: colors.brand, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    saveBtnText: { color: '#fff', fontSize: 13, fontWeight: '800' },
    disabled: { opacity: 0.55 },
    logoutButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 11, borderWidth: 1, borderColor: colors.dangerSoft, backgroundColor: colors.surface, paddingHorizontal: 14 },
    logoutText: { color: colors.danger, fontWeight: '800' },
    // Modal styles
    modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
    modalSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '90%' },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: colors.line },
    modalTitle: { color: colors.ink, fontSize: 18, fontWeight: '800' },
    modalClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
    modalBody: { padding: 20, gap: 14 },
    formError: { color: colors.dangerDark, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 8, fontSize: 13 },
    // Segment control
    segmentRow: { flexDirection: 'row', gap: 8 },
    segment: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
    segmentActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
    segmentText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
    segmentTextActive: { color: colors.brandDark },
    // 2-col row
    row2: { flexDirection: 'row', gap: 10 },
    muted: { color: colors.muted, fontSize: 12 },
    emptyState: { alignItems: 'flex-start', gap: 10, paddingVertical: 12 },
    emptyCta: { alignSelf: 'flex-start', backgroundColor: colors.brandSoft, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
    emptyCtaText: { color: colors.brandDark, fontWeight: '800', fontSize: 13 },
  });
}
