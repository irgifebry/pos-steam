import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { api } from '../../lib/api';
import { digitsOnly, groupNumber, rupiah } from '../../lib/format';
import type { ServicePackage } from '../../types';
import { useTheme } from '../../theme/ThemeContext';
import { useStyles } from '../../theme/useStyles';
import {
  CrudModal,
  DeleteAction,
  ErrorNotice,
  Field,
  VehicleTabs,
  buildStyles,
  type VehicleTabKey,
} from './shared';

// ─── Paket Layanan ────────────────────────────────────────────────────────────

const emptyPaket = { name: '', vehicleType: 'motor' as 'motor' | 'mobil', price: '', royaltyPrice: '', ojolPrice: '', description: '' };

export function PaketSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const [items, setItems] = useState<ServicePackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<ServicePackage | null>(null);
  const [form, setForm] = useState(emptyPaket);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [vehicleTab, setVehicleTab] = useState<VehicleTabKey>('motor');

  const load = useCallback(async () => {
    try {
      const rows = await api.packages.list();
      setItems(rows);
      setError('');
    } catch (cause) {
      // Data lama (bila ada) tetap tampil; error ditampilkan dengan aksi coba lagi.
      setError(cause instanceof Error ? cause.message : 'Gagal memuat paket layanan.');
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
    });
    setFormError('');
    setModalVisible(true);
  }

  async function handleSave() {
    setFormError('');
    const price = Number(form.price);
    if (!form.name.trim()) { setFormError('Nama paket wajib diisi'); return; }
    if (!Number.isInteger(price) || price <= 0) { setFormError('Harga harus angka bulat lebih dari 0'); return; }
    const royaltyPrice = form.royaltyPrice.trim() === '' ? null : Number(form.royaltyPrice);
    if (royaltyPrice !== null && (!Number.isInteger(royaltyPrice) || royaltyPrice < 0)) {
      setFormError('Harga ROYALTY harus angka bulat atau kosong');
      return;
    }
    // OJOL hanya untuk motor: paket mobil selalu menyimpan ojolPrice null.
    const ojolPrice = form.vehicleType === 'motor' && form.ojolPrice.trim() !== ''
      ? Number(form.ojolPrice)
      : null;
    if (ojolPrice !== null && (!Number.isInteger(ojolPrice) || ojolPrice < 0)) {
      setFormError('Harga OJOL harus angka bulat atau kosong');
      return;
    }
    const body = { name: form.name.trim(), vehicleType: form.vehicleType, price, royaltyPrice, ojolPrice, description: form.description.trim() };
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
        <Pressable accessibilityRole="button" onPress={openAdd} style={styles.addBtn}>
          <Plus size={13} color={colors.onBrand} />
          <Text style={styles.addBtnText}>Tambah</Text>
        </Pressable>
      </View>
      {!!error && <ErrorNotice message={error} onRetry={retry} />}
      {loading ? <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} /> : items.length === 0 ? (
        error ? null : (
          <View style={styles.emptyState}>
            <Text style={styles.muted}>Belum ada paket layanan. Tambahkan paket lewat menu Paket Layanan.</Text>
            <Pressable accessibilityRole="button" onPress={openAdd} style={styles.emptyCta}>
              <Text style={styles.emptyCtaText}>Tambah paket layanan</Text>
            </Pressable>
          </View>
        )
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
        <Field label="Nama Paket" styles={styles}>
          <TextInput value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} style={styles.input} placeholder="Cuci Motor Reguler" placeholderTextColor={colors.muted} />
        </Field>
        <Field label="Tipe Kendaraan" styles={styles}>
          <View style={styles.segmentRow}>
            {(['motor', 'mobil'] as const).map((v) => (
              <Pressable
                key={v}
                accessibilityRole="button"
                accessibilityState={{ selected: form.vehicleType === v }}
                onPress={() => setForm({ ...form, vehicleType: v })}
                style={[styles.segment, form.vehicleType === v && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, form.vehicleType === v && styles.segmentTextActive]}>{v === 'motor' ? 'Motor' : 'Mobil'}</Text>
              </Pressable>
            ))}
          </View>
        </Field>
        <Field label="Harga (Rp)" styles={styles}>
          <TextInput value={groupNumber(form.price)} onChangeText={(v) => setForm({ ...form, price: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="25.000" placeholderTextColor={colors.muted} />
        </Field>
        <Field label="Harga ROYALTY (Rp)" styles={styles}>
          <TextInput value={groupNumber(form.royaltyPrice)} onChangeText={(v) => setForm({ ...form, royaltyPrice: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="Kosongkan jika tidak ada" placeholderTextColor={colors.muted} />
          <Text style={styles.royaltyFormHint}>Harga khusus pelanggan ROYALTY. Paket Reguler tetap gratis.</Text>
        </Field>
        {form.vehicleType === 'motor' && (
          <Field label="Harga OJOL (Rp)" styles={styles}>
            <TextInput value={groupNumber(form.ojolPrice)} onChangeText={(v) => setForm({ ...form, ojolPrice: digitsOnly(v) })} style={styles.input} keyboardType="number-pad" placeholder="Kosongkan jika tidak ada" placeholderTextColor={colors.muted} />
            <Text style={styles.royaltyFormHint}>Harga khusus pengemudi ojol. Kosongkan untuk memakai harga normal.</Text>
          </Field>
        )}
        <Field label="Deskripsi (opsional)" styles={styles}>
          <TextInput value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} style={styles.input} placeholder="Opsional" placeholderTextColor={colors.muted} />
        </Field>
        {editing && (
          <DeleteAction
            label="Hapus paket"
            styles={styles}
            onDelete={async () => {
              await api.packages.delete(editing.id);
              setModalVisible(false);
              await load();
            }}
          />
        )}
      </CrudModal>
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
  const [error, setError] = useState('');
  const [vehicleTab, setVehicleTab] = useState<VehicleTabKey>('motor');
  const [editing, setEditing] = useState<ServicePackage | null>(null);
  const [draftPrice, setDraftPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    try {
      const rows = await api.packages.list();
      setItems(motorOnly ? rows.filter((item) => item.vehicleType === 'motor') : rows);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat paket layanan.');
    } finally {
      setLoading(false);
    }
  }, [motorOnly]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const retry = () => {
    setLoading(true);
    void load();
  };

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
      {!!error && <ErrorNotice message={error} onRetry={retry} />}
      {loading ? (
        <ActivityIndicator color={colors.brand} style={{ marginTop: 8 }} />
      ) : items.length === 0 ? (
        error ? null : <Text style={styles.muted}>{motorOnly ? 'Belum ada paket motor.' : 'Belum ada paket layanan.'}</Text>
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
        <Field label={config.label} styles={styles}>
          <TextInput
            value={groupNumber(draftPrice)}
            onChangeText={(v) => { setDraftPrice(digitsOnly(v)); setFormError(''); }}
            style={styles.input}
            keyboardType="number-pad"
            placeholder="Kosongkan untuk harga normal" placeholderTextColor={colors.muted}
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
