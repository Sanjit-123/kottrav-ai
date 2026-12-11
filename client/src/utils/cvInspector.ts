export interface CvPreScreenResult {
  overallStatus: 'Pass Candidate' | 'Needs Review' | 'High Defect Signal';
  confidenceScore: number;
  metrics: {
    edgeCrackDensity: number;
    surfaceVariance: number;
    colorSpread: number;
    meanBrightness: number;
  };
  detectedIssues: string[];
  suggestedDefectCategory: string;
  suggestedSeverity: 'none' | 'minor' | 'major' | 'critical';
  suggestedDecision: 'approved' | 'partial_rework';
  recommendation: string;
  previewDataUrl: string;
}

/**
 * Computes real pixel-level image statistics (edge/fissure density, local surface
 * texture variance, and RGB color spread) on an offscreen HTML5 canvas to pre-screen
 * handicraft inspection photos before supervisor approval.
 */
export function analyzeInspectionPhoto(file: File): Promise<CvPreScreenResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read uploaded image file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or unsupported image format'));
      img.onload = () => {
        const maxDim = 192;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(16, Math.round(img.width * scale));
        const h = Math.max(16, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);

        const lum = new Float32Array(w * h);
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let lSum = 0;

        for (let i = 0; i < w * h; i++) {
          const r = data[i * 4];
          const g = data[i * 4 + 1];
          const b = data[i * 4 + 2];
          const y = 0.299 * r + 0.587 * g + 0.114 * b;
          lum[i] = y;
          rSum += r;
          gSum += g;
          bSum += b;
          lSum += y;
        }

        const totalPx = w * h;
        const meanR = rSum / totalPx;
        const meanG = gSum / totalPx;
        const meanB = bSum / totalPx;
        const meanBrightness = Math.round(lSum / totalPx);

        let highContrastEdges = 0;
        let localDiffSum = 0;
        let colorDevSum = 0;
        let innerPx = 0;

        for (let y = 1; y < h - 1; y++) {
          for (let x = 1; x < w - 1; x++) {
            const idx = y * w + x;
            const c = lum[idx];
            const gx = Math.abs(lum[idx + 1] - lum[idx - 1]);
            const gy = Math.abs(lum[idx + w] - lum[idx - w]);
            const grad = gx + gy;
            localDiffSum += grad;
            if (grad > 68 && c < meanBrightness * 0.72) {
              highContrastEdges++;
            }
            const r = data[idx * 4];
            const g = data[idx * 4 + 1];
            const b = data[idx * 4 + 2];
            colorDevSum += Math.abs(r - meanR) + Math.abs(g - meanG) + Math.abs(b - meanB);
            innerPx++;
          }
        }

        const edgeCrackDensity = Number(((highContrastEdges / Math.max(1, innerPx)) * 100).toFixed(1));
        const surfaceVariance = Number((localDiffSum / Math.max(1, innerPx)).toFixed(1));
        const colorSpread = Number((colorDevSum / Math.max(1, innerPx * 3)).toFixed(1));

        const detectedIssues: string[] = [];
        if (edgeCrackDensity >= 6.5) {
          detectedIssues.push('Sharp dark fissure or edge irregularity candidate detected');
        }
        if (surfaceVariance >= 26) {
          detectedIssues.push('Elevated surface finishing / texture variance across product face');
        }
        if (colorSpread >= 38) {
          detectedIssues.push('Uneven color or natural finish distribution');
        }
        if (meanBrightness < 45 || meanBrightness > 230) {
          detectedIssues.push('Sub-optimal lighting exposure in inspection photo (retake recommended)');
        }

        let overallStatus: CvPreScreenResult['overallStatus'] = 'Pass Candidate';
        let suggestedSeverity: CvPreScreenResult['suggestedSeverity'] = 'none';
        let suggestedDefectCategory = 'None';
        let suggestedDecision: CvPreScreenResult['suggestedDecision'] = 'approved';
        let recommendation =
          'Surface finish, edge continuity, and color uniformity fall within normal inspection bounds. Supervisor may proceed with approval.';

        if (detectedIssues.length >= 2 || edgeCrackDensity >= 9.5) {
          overallStatus = 'High Defect Signal';
          suggestedSeverity = 'major';
          suggestedDefectCategory = edgeCrackDensity >= 6.5 ? 'Structural Crack / Edge Defect' : 'Surface Finishing';
          suggestedDecision = 'partial_rework';
          recommendation = 'Rework surface finishing and inspect flagged high-contrast seam/crack region before dispatch.';
        } else if (detectedIssues.length === 1) {
          overallStatus = 'Needs Review';
          suggestedSeverity = 'minor';
          suggestedDefectCategory =
            edgeCrackDensity >= 6.5
              ? 'Minor Seam / Edge Irregularity'
              : colorSpread >= 38
                ? 'Color / Polish Variance'
                : 'Surface Finishing';
          suggestedDecision = 'partial_rework';
          recommendation = 'Supervisor physical check advised on highlighted finish/color variation before final batch sign-off.';
        } else {
          detectedIssues.push('Surface finishing, crack edges, and color spread within clean thresholds');
        }

        const confidenceScore = Math.max(68, Math.min(96, Math.round(92 - Math.abs(surfaceVariance - 14) * 0.4)));

        resolve({
          overallStatus,
          confidenceScore,
          metrics: {
            edgeCrackDensity,
            surfaceVariance,
            colorSpread,
            meanBrightness,
          },
          detectedIssues,
          suggestedDefectCategory,
          suggestedSeverity,
          suggestedDecision,
          recommendation,
          previewDataUrl: dataUrl,
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}
