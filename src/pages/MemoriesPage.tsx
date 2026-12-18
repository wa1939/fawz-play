import React, { useState, useRef, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import BottomNav from '@/components/BottomNav';
import { Camera, ImagePlus, Trash2, X, Loader2, Download, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'framer-motion';

const MemoriesPage: React.FC = () => {
  const { t, dir } = useLanguage();
  const { user } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [viewPhoto, setViewPhoto] = useState<any>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  const { data: photos, isLoading } = useQuery({
    queryKey: ['fawz_photos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('match_photos').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!photos || photos.length === 0) return;
    const paths = photos.map((p: any) => p.storage_path).filter((p: string) => !signedUrls[p]);
    if (paths.length === 0) return;
    supabase.storage.from('match-photos').createSignedUrls(paths, 3600).then(({ data }) => {
      if (!data) return;
      setSignedUrls(prev => {
        const next = { ...prev };
        data.forEach((d: any) => { if (d.signedUrl && d.path) next[d.path] = d.signedUrl; });
        return next;
      });
    });
  }, [photos]);

  useEffect(() => {
    const channel = supabase
      .channel('fawz_photos_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_photos' }, () => {
        qc.invalidateQueries({ queryKey: ['fawz_photos'] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [qc]);

  const handleUpload = async (file: File) => {
    if (!user) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from('match-photos').upload(path, file, { contentType: file.type });
      if (uploadError) throw uploadError;
      const { error: insertError } = await supabase.from('match_photos').insert({
        user_id: user.id,
        storage_path: path,
        caption: caption || null,
      });
      if (insertError) throw insertError;
      setCaption('');
      qc.invalidateQueries({ queryKey: ['fawz_photos'] });
      toast.success(t('تم رفع الصورة!', 'Photo uploaded!'));
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    }
    setUploading(false);
  };

  const deleteMutation = useMutation({
    mutationFn: async (photo: any) => {
      await supabase.storage.from('match-photos').remove([photo.storage_path]);
      await supabase.from('match_photos').delete().eq('id', photo.id);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['fawz_photos'] });
      setViewPhoto(null);
      toast.success(t('تم حذف الصورة', 'Photo deleted'));
    },
  });

  const getUrl = (p: string) => signedUrls[p] || '';

  return (
    <div className="min-h-screen bg-background pb-24" dir={dir}>
      <div className="relative overflow-hidden bg-paper text-ink pb-8 pt-2">
        <div className="relative z-10 px-4 safe-top pb-4">
          <h1 className="text-xl font-bold">{t('ذكريات الدورة', 'Games Memories')}</h1>
          <p className="text-xs text-ink/70 mt-1">{t('شارك لحظاتك من الملاعب', 'Share moments from the games')}</p>
        </div>
      </div>

      <div className="px-4 -mt-4 space-y-4">
        {user && (
          <div className="bg-card rounded-md p-4 shadow-elevated border border-primary/20 space-y-3">
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpload(f); e.target.value = ''; }} />
            <input type="text" placeholder={t('أضف وصف...', 'Add caption...')} value={caption} onChange={(e) => setCaption(e.target.value)}
              className="w-full bg-muted rounded-md px-3 py-2 text-sm border-0 outline-none" />
            <div className="flex gap-2">
              <Button onClick={() => fileRef.current?.click()} disabled={uploading} className="flex-1 bg-primary text-primary-foreground">
                {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Camera className="w-4 h-4 mr-1" />}
                {uploading ? t('جارٍ الرفع...', 'Uploading...') : t('التقط صورة', 'Take Photo')}
              </Button>
              <Button variant="outline" onClick={() => {
                const input = document.createElement('input');
                input.type = 'file'; input.accept = 'image/*';
                input.onchange = (e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) handleUpload(f); };
                input.click();
              }} disabled={uploading}>
                <ImagePlus className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {isLoading && <div className="text-center py-8"><Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" /></div>}

        <div className="grid grid-cols-2 gap-2">
          {photos?.map((photo: any) => {
            const url = getUrl(photo.storage_path);
            return (
              <motion.div key={photo.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}
                className="relative aspect-square rounded-md overflow-hidden cursor-pointer bg-muted"
                onClick={() => url && setViewPhoto(photo)}>
                {url ? (
                  <img src={url} alt={photo.caption || ''} className="w-full h-full object-cover" loading="lazy" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin text-primary/50" /></div>
                )}
                {photo.caption && (
                  <div className="absolute bottom-0 left-0 right-0 /60 p-2">
                    <p className="text-ink text-[10px] truncate">{photo.caption}</p>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>

        {photos?.length === 0 && !isLoading && (
          <div className="text-center py-12">
            <Camera className="w-12 h-12 mx-auto text-muted-foreground/30 mb-3" />
            <p className="text-sm text-muted-foreground">{t('لا توجد صور بعد. كن أول من يشارك!', 'No photos yet. Be the first to share!')}</p>
          </div>
        )}
      </div>

      <AnimatePresence>
        {viewPhoto && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/95 flex flex-col p-4" onClick={() => setViewPhoto(null)}>
            <div className="absolute top-4 right-4 z-10 flex gap-2">
              <Button size="icon" variant="secondary" onClick={(e) => { e.stopPropagation(); setViewPhoto(null); }}><X className="w-5 h-5" /></Button>
            </div>
            <div className="flex-1 flex items-center justify-center pt-16" onClick={(e) => e.stopPropagation()}>
              <img src={getUrl(viewPhoto.storage_path)} alt="" className="max-w-full max-h-full rounded-md object-contain" />
            </div>
            {viewPhoto.user_id === user?.id && (
              <div className="text-center mt-3" onClick={(e) => e.stopPropagation()}>
                <Button variant="destructive" size="sm" onClick={() => deleteMutation.mutate(viewPhoto)}>
                  <Trash2 className="w-3.5 h-3.5 mr-1" /> {t('حذف', 'Delete')}
                </Button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <BottomNav />
    </div>
  );
};

export default MemoriesPage;
