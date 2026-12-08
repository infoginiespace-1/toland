export interface MasterFabricRow {
  code: string;
  name: string;
  composition: string;
  fabricType: string;
  gsm: number | null;
  widthInches: number | null;
  stockMeters: number;
  isActive: boolean;
}

export interface MasterLotRow {
  sku: string;
  lot: string;
  productType: string;
  category: string;
  fit: string;
  colours: string[];
  sizes: string[];
  fabric: string | null;
  mrp: number;
  stdCost: number;
  flow: 'purana' | 'cutting se' | 'poora';
  status: 'Active' | 'Completed' | 'In Production';
}

export const MASTER_FABRICS: MasterFabricRow[] = [
  { code: 'FAB-001', name: 'Instagram-55 / Slub', composition: 'Denim', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-002', name: 'Kesar-C (knitted)', composition: 'Knitted denim', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-003', name: 'Vijay-P (knitted)', composition: 'Knitted denim', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-004', name: 'Knitted (Pitambara)', composition: 'Knitted denim', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-005', name: 'Acru', composition: 'Denim (acru)', fabricType: 'Ecru', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-006', name: 'RFD', composition: 'Denim RFD', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-007', name: 'Denim (naam baaki)', composition: 'Denim — quality pata nahi', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-008', name: 'Rigid indigo 3/1 (Pitambara)', composition: '3/1 Rigid indigo', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-009', name: 'Cotton (Arup Mishra)', composition: 'Cotton', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-010', name: 'Linen / Cotton (Palmani)', composition: 'Linen cotton', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-011', name: 'Shirt fabric (Kailash)', composition: 'Shirt cotton', fabricType: 'RFD', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-012', name: 'QNO-120', composition: '', fabricType: 'Ecru', gsm: null, widthInches: 72, stockMeters: 0, isActive: true },
  { code: 'FAB-013', name: 'DNO-LUCKY-12- ACRU', composition: '', fabricType: 'ACRU', gsm: 81.8, widthInches: 198, stockMeters: 471, isActive: true },
  { code: 'FAB-014', name: 'Knitted-Non Lycra', composition: '', fabricType: 'Cotton', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-015', name: '3/1 COTTON-NON LYCRA', composition: '', fabricType: 'Cotton', gsm: null, widthInches: null, stockMeters: 0, isActive: true },
  { code: 'FAB-016', name: 'DNO-KING ROLL-3', composition: 'Denim', fabricType: 'Knitted', gsm: null, widthInches: 159, stockMeters: 347, isActive: true },
  { code: 'FAB-017', name: 'DNO-840', composition: '3/1 COTTON', fabricType: '3/1 COTTON', gsm: null, widthInches: null, stockMeters: 0, isActive: false },
  { code: 'FAB-018', name: 'DNO-840-ROLL 4', composition: 'Rigid', fabricType: '3/1 COTTON', gsm: null, widthInches: 200, stockMeters: 371, isActive: true },
];

export const MASTER_LOTS: MasterLotRow[] = [
  { sku: 'SKU001', lot: 'DM001', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Mid Blue', 'Dark Blue', 'Sky Blue'], sizes: ['30', '32', '34', '36', '38'], fabric: 'Instagram-55 / Slub', mrp: 1349, stdCost: 230.84, flow: 'purana', status: 'Active' },
  { sku: 'SKU002', lot: 'DM002', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Mid Blue', 'Sky Blue', 'Dark Blue', 'Bullish Grey', 'Dark Grey'], sizes: ['30', '32', '34', '36', '38'], fabric: 'Instagram-55 / Slub', mrp: 1349, stdCost: 230.84, flow: 'purana', status: 'Active' },
  { sku: 'SKU003', lot: 'DM003', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Dark Blue', 'Mid Blue', 'Bullish Grey'], sizes: ['26', '28', '30', '32', '34', '36'], fabric: 'Kesar-C (knitted)', mrp: 1099, stdCost: 232.92, flow: 'purana', status: 'Active' },
  { sku: 'SKU004', lot: 'DM004', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Mid Bleach', 'Dark Grey', 'Dark Blue', 'Mid Blue', 'Mid Grey', 'BLUE'], sizes: ['26', '28', '30', '32', '34', '36'], fabric: 'Vijay-P (knitted)', mrp: 1049, stdCost: 228.76, flow: 'purana', status: 'Active' },
  { sku: 'SKU005', lot: 'DM005', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Mid Blue', 'Ice Blue', 'Dark Blue'], sizes: ['26', '28', '30', '32', '34'], fabric: 'Kesar-C (knitted)', mrp: 1160, stdCost: 195.48, flow: 'purana', status: 'Active' },
  { sku: 'SKU006', lot: 'DM006', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Mid Blue', 'Dark Blue', 'Black', 'Ice Blue'], sizes: ['26', '28', '30', '32', '34'], fabric: 'Kesar-C (knitted)', mrp: 1160, stdCost: 226.68, flow: 'purana', status: 'Active' },
  { sku: 'SKU007', lot: 'DM007', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Carbon Blue', 'Dark Grey', 'Ice Blue', 'Classic Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Vijay-P (knitted)', mrp: 0, stdCost: 216.28, flow: 'purana', status: 'Active' },
  { sku: 'SKU008', lot: 'DM008', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Light Grey', 'Mid Blue', 'Navy Blue', 'Dark Grey', 'SKY'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Vijay-P (knitted)', mrp: 1299, stdCost: 218.36, flow: 'purana', status: 'Active' },
  { sku: 'SKU009', lot: 'DM009', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Mid Blue', 'Black'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Vijay-P (knitted)', mrp: 0, stdCost: 224.6, flow: 'purana', status: 'Active' },
  { sku: 'SKU010', lot: 'DM010', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Classic Grey', 'Carbon Blue', 'Sky Blue', 'Light Blue', 'Mid Blue', 'Classic Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Vijay-P (knitted)', mrp: 0, stdCost: 228.76, flow: 'purana', status: 'Active' },
  { sku: 'SKU011', lot: 'DM011', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Sky Blue', 'Black', 'Dark Blue', 'Grey', 'Camel'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Instagram-55 / Slub', mrp: 0, stdCost: 216.28, flow: 'purana', status: 'Active' },
  { sku: 'SKU012', lot: 'DM012', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Light Grey', 'Mid Blue', 'Light Blue', 'Sky Blue', 'Navy Blue', 'Dark Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Instagram-55 / Slub', mrp: 0, stdCost: 216.28, flow: 'purana', status: 'Active' },
  { sku: 'SKU013', lot: 'DM013', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Dark Blue', 'Carbon Blue', 'Mid Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Instagram-55 / Slub', mrp: 0, stdCost: 218.36, flow: 'purana', status: 'Active' },
  { sku: 'SKU014', lot: 'DM014', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Dark Blue', 'Light Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Vijay-P (knitted)', mrp: 0, stdCost: 224.6, flow: 'purana', status: 'Active' },
  { sku: 'SKU015', lot: 'DM015', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Sulphur Blue', 'Bullish Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 154.75, flow: 'purana', status: 'Active' },
  { sku: 'SKU016', lot: 'DM016', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Olive Green', 'Brown'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 156.15, flow: 'purana', status: 'Active' },
  { sku: 'SKU017', lot: 'DM017', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Grey', 'Camel', 'Black', 'Sky Blue', 'Khaki'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 150.53, flow: 'purana', status: 'Active' },
  { sku: 'SKU018', lot: 'DM018', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Dark Grey', 'Dark Blue', 'Classic Indigo', 'Sulphur Blue', 'Biz C', 'Brown'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Acru', mrp: 999, stdCost: 125.21, flow: 'purana', status: 'Active' },
  { sku: 'SKU019', lot: 'DM019', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Slate Grey', 'Brown', 'Washed Black', 'G Black', 'Washed', 'Z Black', 'Light Brown'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Acru', mrp: 999, stdCost: 140.68, flow: 'purana', status: 'Active' },
  { sku: 'SKU020', lot: 'DM020', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Slate Blue', 'Green', 'Black', 'Sulphur Blue', 'Washed Black', 'Slate Grey', 'Z Black', 'Cement'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Acru', mrp: 999, stdCost: 140.68, flow: 'purana', status: 'Active' },
  { sku: 'SKU021', lot: 'DM021', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Light Khaki', 'Grey', 'Navy Blue', 'Navy Denim', 'Peacock Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Acru', mrp: 999, stdCost: 129.43, flow: 'purana', status: 'Active' },
  { sku: 'SKU022', lot: 'DM022', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Light Grey', 'Brown', 'Dark Grey', 'Bullish Grey', 'G Grey', 'Light Brown', 'Black', 'Light Khaki'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Acru', mrp: 999, stdCost: 128.02, flow: 'purana', status: 'Active' },
  { sku: 'SKU023', lot: 'DM023', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Ice Blue', 'Smoke Black', 'Black'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 175.85, flow: 'purana', status: 'Active' },
  { sku: 'SKU024', lot: 'DM024', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Carbon Blue', 'Khaki', 'Classic Blue', 'Black'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 156.15, flow: 'purana', status: 'Active' },
  { sku: 'SKU025', lot: 'DM025', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Dark Blue', 'Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 184.29, flow: 'purana', status: 'Active' },
  { sku: 'SKU026', lot: 'DM026', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Mid Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 171.63, flow: 'purana', status: 'Active' },
  { sku: 'SKU027', lot: 'DM027', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Carbon Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 184.29, flow: 'purana', status: 'Active' },
  { sku: 'SKU028', lot: 'DM028', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Dark Blue'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 175.85, flow: 'purana', status: 'Active' },
  { sku: 'SKU029', lot: 'DM029', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Grey', 'Dark Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 175.85, flow: 'purana', status: 'Active' },
  { sku: 'SKU030', lot: 'DM030', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Slate Blue', 'Slate Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 175.85, flow: 'purana', status: 'Active' },
  { sku: 'SKU031', lot: 'DM031', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Navy Blue', 'Dark Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 202.58, flow: 'purana', status: 'Active' },
  { sku: 'SKU032', lot: 'DM032', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Standard'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 192.73, flow: 'purana', status: 'Completed' },
  { sku: 'SKU033', lot: 'DM033', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 194.14, flow: 'purana', status: 'Active' },
  { sku: 'SKU034', lot: 'DM034', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Dark Blue', 'Grey', 'Mid Blue', 'Dark Grey'], sizes: ['30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU035', lot: 'DM035', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['G Black'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 164.6, flow: 'purana', status: 'Active' },
  { sku: 'SKU036', lot: 'DM036', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Black', 'Dark Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 167.41, flow: 'purana', status: 'Active' },
  { sku: 'SKU037', lot: 'DM037', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Black'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 164.6, flow: 'purana', status: 'Active' },
  { sku: 'SKU038', lot: 'DM038', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Smoke Grey'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 164.6, flow: 'purana', status: 'Active' },
  { sku: 'SKU039', lot: 'DM039', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Black'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 154.75, flow: 'purana', status: 'Active' },
  { sku: 'SKU040', lot: 'DM040', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Dark Grey'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 149.12, flow: 'purana', status: 'Active' },
  { sku: 'SKU041', lot: 'DM041', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Brown'], sizes: ['28', '30', '32', '34'], fabric: 'Instagram-55 / Slub', mrp: 0, stdCost: 173.04, flow: 'purana', status: 'Active' },
  { sku: 'SKU042', lot: 'DM042', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Dark Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Instagram-55 / Slub', mrp: 1499, stdCost: 142.09, flow: 'purana', status: 'Active' },
  { sku: 'SKU043', lot: 'DM043', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Sky Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Instagram-55 / Slub', mrp: 0, stdCost: 140.68, flow: 'purana', status: 'Active' },
  { sku: 'SKU044', lot: 'DM044', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Mid Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Instagram-55 / Slub', mrp: 0, stdCost: 143.49, flow: 'purana', status: 'Active' },
  { sku: 'SKU045', lot: 'DM045', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Mid Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 0, stdCost: 255, flow: 'purana', status: 'Active' },
  { sku: 'SKU046', lot: 'DM046', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Standard'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 0, stdCost: 255, flow: 'purana', status: 'Active' },
  { sku: 'SKU047', lot: 'DM047', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Smoke Black'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 0, stdCost: 275, flow: 'purana', status: 'Active' },
  { sku: 'SKU048', lot: 'DM048', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Mid Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 1349, stdCost: 275, flow: 'purana', status: 'Active' },
  { sku: 'SKU049', lot: 'DM049', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Dark Grey'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 0, stdCost: 275, flow: 'purana', status: 'Active' },
  { sku: 'SKU050', lot: 'DM050', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Light Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 0, stdCost: 267.5, flow: 'purana', status: 'Active' },
  { sku: 'SKU051', lot: 'DM051', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Mid Bleach'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 0, stdCost: 285, flow: 'purana', status: 'Active' },
  { sku: 'SKU052', lot: 'DM052', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Dark Blue'], sizes: ['28', '30', '32', '34'], fabric: 'Knitted (Pitambara)', mrp: 0, stdCost: 265, flow: 'purana', status: 'Active' },
  { sku: 'SKU053', lot: 'DM053', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Slate Blue', 'Dark Grey', 'Cement', 'Z Black', 'Black'], sizes: ['28', '30', '32', '34'], fabric: 'Acru', mrp: 1299, stdCost: 180.18, flow: 'purana', status: 'Completed' },
  { sku: 'SKU054', lot: 'DM054', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Bullish Grey', 'Dark Grey', 'Brown', 'B Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Acru', mrp: 1299, stdCost: 180.18, flow: 'purana', status: 'Completed' },
  { sku: 'SKU055', lot: 'DM055', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Simple Cargo', colours: ['Brown', 'Indian Blue', 'Olive Green', 'Slate Blue', 'Sky'], sizes: ['28', '30', '32'], fabric: 'Acru', mrp: 1049, stdCost: 180.18, flow: 'purana', status: 'Active' },
  { sku: 'SKU056', lot: 'DM056', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Brown', 'Sky Blue', 'Slate Blue', 'Dusty Grey'], sizes: ['28', '30', '32'], fabric: 'Acru', mrp: 0, stdCost: 168.96, flow: 'purana', status: 'Active' },
  { sku: 'SKU057', lot: 'DM057', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Light Grey', 'Sky Blue', 'Dark Grey'], sizes: ['28', '30', '32'], fabric: 'Acru', mrp: 0, stdCost: 157.44, flow: 'purana', status: 'Active' },
  { sku: 'SKU058', lot: 'DM058', productType: 'Semi Cargo With Elastic', category: 'Denim Jeans', fit: 'Semi Cargo (elastic)', colours: ['Black', 'Brown', 'Pista', 'Sky'], sizes: ['28', '30', '32'], fabric: 'RFD', mrp: 1299, stdCost: 550.58, flow: 'purana', status: 'Completed' },
  { sku: 'SKU059', lot: 'DM059', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Steel Grey', 'Black', 'Bullish Grey', 'Khaki'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 1099, stdCost: 0, flow: 'cutting se', status: 'Active' },
  { sku: 'SKU060', lot: 'DM060', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Dark Grey', 'Brown', 'Slate Blue', 'Pista', 'Blue', 'Sky'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 1099, stdCost: 454.87, flow: 'cutting se', status: 'Completed' },
  { sku: 'SKU061', lot: 'DM065', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Black', 'Navy Blue', 'Blue', 'Grey', 'Dark Grey'], sizes: ['28', '30', '32', '34'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 0, flow: 'poora', status: 'Active' },
  { sku: 'SKU062', lot: 'DM066', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Navy Blue', 'Light Khaki', 'Dark Grey', 'Z Black', 'Slate Blue'], sizes: ['30', '32', '34', '36', '38'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 0, flow: 'poora', status: 'Active' },
  { sku: 'SKU063', lot: 'DM067', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Regular', colours: ['Light Brown', 'Navy Blue'], sizes: ['30', '32', '36', '38'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 0, flow: 'poora', status: 'Active' },
  { sku: 'SKU064', lot: 'COT01', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Yo Cut', colours: ['Smoke Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU065', lot: 'COT02', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Yo Cut', colours: ['Mehndi Gold'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU066', lot: 'COT03', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Yo Cut', colours: ['Green'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU067', lot: 'COT04', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Yo Cut', colours: ['Landish Brown'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU068', lot: 'COT05', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Cut Pocket', colours: ['Brown'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU069', lot: 'COT06', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Cut Pocket', colours: ['Mid Cream'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU070', lot: 'COT07', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Cut Pocket', colours: ['Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU071', lot: 'COT08', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Cut Pocket', colours: ['Silver Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU072', lot: 'COT09', productType: 'Cotton Pant', category: 'Cotton Pant', fit: 'Yo Cut', colours: ['Pinky Grey'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Cotton (Arup Mishra)', mrp: 0, stdCost: 76, flow: 'purana', status: 'Active' },
  { sku: 'SKU073', lot: 'LN05', productType: 'Linen Pant', category: 'Linen Pant', fit: 'Regular', colours: ['Olive', 'Pista', 'Black', 'White', 'Biscuit', 'Cream'], sizes: ['28', '30', '32', '34'], fabric: 'Linen / Cotton (Palmani)', mrp: 0, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU074', lot: 'LN06', productType: 'Linen Pant', category: 'Linen Pant', fit: 'Regular', colours: ['Standard'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Linen / Cotton (Palmani)', mrp: 0, stdCost: 0, flow: 'purana', status: 'Completed' },
  { sku: 'SKU075', lot: 'SH01', productType: 'Shirt', category: 'Shirt', fit: 'Regular', colours: ['Standard'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Shirt fabric (Kailash)', mrp: 0, stdCost: 0, flow: 'purana', status: 'Completed' },
  { sku: 'SKU076', lot: 'HP030', productType: 'Half Pant', category: 'Shorts', fit: 'Regular', colours: ['Standard'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU077', lot: 'HP031', productType: 'Half Pant', category: 'Shorts', fit: 'Regular', colours: ['Standard'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Denim (naam baaki)', mrp: 0, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU078', lot: 'TPB058/DAMAGE', productType: 'DAMAGE', category: 'Jeans', fit: 'Regular', colours: ['PISTA', 'BROWN'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 700, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU079', lot: 'TPL060', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Baggy', colours: ['Sky Blue'], sizes: ['28', '30', '32', '34'], fabric: 'RFD', mrp: 1099, stdCost: 0, flow: 'cutting se', status: 'Active' },
  { sku: 'SKU080', lot: '62', productType: 'Denim Jeans', category: 'Denim Jeans', fit: 'Straight', colours: ['Khaki', 'Dark Blue', 'Light Grey', 'Indian Blue', 'Dark Green'], sizes: ['28', '30', '32', '34', '36'], fabric: 'Acru', mrp: 0, stdCost: 1011.55, flow: 'cutting se', status: 'In Production' },
  { sku: 'SKU081', lot: '69', productType: 'Denim jeans Straight Fit', category: 'Jeans', fit: 'Narrow', colours: ['Brown'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 1399, stdCost: 0, flow: 'poora', status: 'Active' },
  { sku: 'SKU082', lot: 'Lot DM062', productType: 'Denim Jeans', category: 'Jeans', fit: 'Straight', colours: ['Sky'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 1399, stdCost: 0, flow: 'cutting se', status: 'Active' },
  { sku: 'SKU083', lot: '69 DM069', productType: 'Denim Jeans', category: 'Jeans', fit: 'Narrow', colours: ['Light Grey'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 1399, stdCost: 0, flow: 'poora', status: 'Active' },
  { sku: 'SKU084', lot: '63 DM063', productType: 'Denim Jeans', category: 'Jeans', fit: 'Straight Fit', colours: ['Pista'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 1399, stdCost: 0, flow: 'poora', status: 'Active' },
  { sku: 'SKU085', lot: 'Linen 06', productType: 'Linen', category: 'Linen Pant', fit: 'Regular', colours: ['Black', 'CREAM'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 1149, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU086', lot: 'Linen 05', productType: 'Linen', category: 'Linen Pant', fit: 'Regular', colours: ['Black'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 1199, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU087', lot: '01-Black-white Print', productType: 'Shirt', category: 'Shirt', fit: 'Regular', colours: ['Black with White print-s'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 250, stdCost: 0, flow: 'purana', status: 'Active' },
  { sku: 'SKU088', lot: 'Green-white Print', productType: 'Shirt', category: 'Shirt', fit: 'Regular', colours: ['Green with Whit Print'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 0, stdCost: 0, flow: 'poora', status: 'Active' },
  { sku: 'SKU090', lot: 'DM068', productType: 'JEANS', category: 'Denim Jeans', fit: 'Straight Fit', colours: ['BROWN'], sizes: ['26', '28', '30', '32', '34', '36', '38'], fabric: null, mrp: 1399, stdCost: 0, flow: 'poora', status: 'Active' },
];

export interface MasterReadyStockEntry {
  sku: string;
  color: string;
  wash?: string;
  salePrice?: number;
  sizes: Record<string, number>;
}

/**
 * Verified Ready Finished Stock (47 pcs total) from TOLAND Lot-Color-Size Stock sheet.
 */
export const MASTER_READY_STOCK: MasterReadyStockEntry[] = [
  { sku: 'SKU060', color: 'Pista', wash: 'Pista Wash', salePrice: 929, sizes: { '28': 2, '30': 2, '32': 4, '34': 2 } },
  { sku: 'SKU060', color: 'Sky', wash: 'Denim (naam baaki)', salePrice: 929, sizes: { '28': 1, '30': 1, '32': 1 } },
  { sku: 'SKU060', color: 'Blue', wash: 'Blue Wash', salePrice: 929, sizes: { '28': 1, '30': 1, '32': 1, '34': 1 } },
  { sku: 'SKU053', color: 'Cement', wash: 'Cement Wash', salePrice: 999, sizes: { '28': 2, '34': 1 } },
  { sku: 'SKU053', color: 'Black', wash: 'Acru', salePrice: 999, sizes: { '30': 1, '32': 3 } },
  { sku: 'SKU053', color: 'Slate Blue', wash: 'Acru', salePrice: 999, sizes: { '32': 11 } },
  { sku: 'SKU054', color: 'Brown', wash: 'Acru', salePrice: 999, sizes: { '36': 3 } },
  { sku: 'SKU054', color: 'B Grey', wash: 'B Grey Wash', salePrice: 999, sizes: { '36': 3 } },
  { sku: 'SKU018', color: 'Dark Grey', wash: 'Acru', salePrice: 849, sizes: { '34': 6 } },
];

export function getFabricConsumptionPerPiece(row: Pick<MasterLotRow, 'category' | 'productType' | 'fit'>): number {
  const hay = `${row.category} ${row.productType} ${row.fit}`.toLowerCase();
  if (/half[\s-]*pant|shorts/.test(hay)) return 0.75;
  if (/shirt/.test(hay)) return 1.45;
  if (/baggy|cargo/.test(hay)) return 1.35;
  return 1.25;
}
