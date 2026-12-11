
import { Component, ElementRef, ViewChild, AfterViewInit, signal, inject, output, effect, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '../../services/language.service';
import { AuthService } from '../../services/auth.service';
import { GamificationService } from '../../services/gamification.service';
import * as d3 from 'd3';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

type ProfileTab = 'overview' | 'settings' | 'history' | 'financial' | 'gamification' | 'records';

interface Appointment {
  id: number;
  date: string;
  doctorName: string;
  specialtyKey: string;
  type: 'Video' | 'Presencial';
  fileUrl?: string;
  price?: number;
}

interface Transaction {
    id: string;
    date: string;
    description: string;
    amount: number;
    status: 'paid' | 'pending';
}

interface RecordDoc {
    id: number;
    date: string;
    type: 'Prescription' | 'Exam Result' | 'Sick Note' | 'Patient Upload' | 'Invoice';
    doctor: string;
    fileUrl: string;
}

interface Reward {
    id: number;
    titleKey: string;
    cost: number;
    bgClass: string;
}

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './user-profile.component.html'
})
export class UserProfileComponent implements AfterViewInit {
  @ViewChild('statsChart') statsChart!: ElementRef;
  goBack = output<void>();
  navigateToPlans = output<void>();

  langService = inject(LanguageService);
  authService = inject(AuthService);
  gameService = inject(GamificationService);
  t = this.langService.t;

  activeTab = signal<ProfileTab>('overview');

  // User Data from Auth
  user = this.authService.currentUser;
  
  // Computed permission check
  isPremiumOrBasic = computed(() => {
    const plan = this.user()?.planId;
    return plan === 'basic' || plan === 'premium';
  });
  
  isPremium = computed(() => {
    return this.user()?.planId === 'premium';
  });

  isBasic = computed(() => {
      return this.user()?.planId === 'basic';
  });

  // Mock Profile Form Data
  profileForm = {
    firstName: 'Alex',
    lastName: 'Johnson',
    email: 'alex@clyro.com',
    bio: ''
  };

  // Stats
  xp = this.gameService.xp;
  totalPoints = this.gameService.totalPoints;
  level = this.gameService.level;

  userStats = {
    rank: 'Global Rank #42',
    points: 0 
  };

  history = signal<Appointment[]>([
    { id: 1, date: '2023-10-15', doctorName: 'Dr. Sarah Smith', specialtyKey: 'specCardio', type: 'Video', fileUrl: 'mock_prescription.pdf', price: 350 },
    { id: 2, date: '2023-09-22', doctorName: 'Dr. John Doe', specialtyKey: 'specNeuro', type: 'Video', price: 420 },
    { id: 3, date: '2023-08-10', doctorName: 'Dra. Ana Silva', specialtyKey: 'specDerma', type: 'Presencial', fileUrl: 'mock_note.pdf', price: 280 }
  ]);

  // NEW: Upcoming Appointments Logic
  upcomingAppointments = signal<any[]>([]);

  records = signal<RecordDoc[]>([
      { id: 101, date: '2023-10-15', type: 'Prescription', doctor: 'Dr. Sarah Smith', fileUrl: 'rx_cardio_101.pdf' },
      { id: 102, date: '2023-09-22', type: 'Exam Result', doctor: 'Lab Tech', fileUrl: 'blood_work_102.pdf' },
      { id: 103, date: '2023-08-10', type: 'Sick Note', doctor: 'Dra. Ana Silva', fileUrl: 'sick_note_103.pdf' }
  ]);

  transactions = signal<Transaction[]>([
      { id: 'INV-001', date: '2023-10-15', description: 'Consultation - Dr. Sarah', amount: 350, status: 'paid' },
      { id: 'INV-002', date: '2023-09-22', description: 'Consultation - Dr. John', amount: 420, status: 'paid' }
  ]);

  rewards: Reward[] = [
      { id: 1, titleKey: 'reward1', cost: 1000, bgClass: 'from-blue-600 to-cyan-500' },
      { id: 2, titleKey: 'reward2', cost: 1500, bgClass: 'from-purple-600 to-pink-500' },
      { id: 3, titleKey: 'reward3', cost: 5000, bgClass: 'from-orange-500 to-red-500' },
      { id: 4, titleKey: 'reward4', cost: 3000, bgClass: 'from-green-500 to-teal-500' },
  ];

  // Modals
  showGamificationUpsell = signal(false);
  
  // Document Viewer Modal State
  showDocViewer = signal(false);
  selectedDocName = signal('');
  selectedDocType = signal('');
  selectedDocContent = signal<any>(null); // For dynamic content generation
  isGeneratingFile = signal(false);

  constructor() {
     effect(() => {
         if (this.activeTab() === 'overview') {
             setTimeout(() => this.renderChart(), 100);
         }
         if (this.activeTab() === 'history') {
             this.loadUpcoming();
         }
     });
  }

  ngAfterViewInit() {
    this.renderChart();
    window.addEventListener('resize', () => this.renderChart());
  }

  loadUpcoming() {
      // Simulate retrieving from DB (saved during Telemedicine flow)
      const saved = localStorage.getItem('clyro_appointments');
      if (saved) {
          this.upcomingAppointments.set(JSON.parse(saved));
      }
  }

  selectTab(tab: ProfileTab) {
      this.activeTab.set(tab);
  }

  saveProfile() {
      alert('Profile updated successfully!');
  }

  // --- DOCUMENT VIEWER LOGIC ---

  openRecordViewer(docName: string, docType: string) {
      this.selectedDocName.set(docName);
      this.selectedDocType.set(docType);
      
      // Generate Realistic Content based on Type
      this.selectedDocContent.set(this.generateMockContent(docType, docName));
      
      this.showDocViewer.set(true);
  }

  closeDocViewer() {
      this.showDocViewer.set(false);
      this.selectedDocContent.set(null);
  }

  // Generates structured data for the preview
  private generateMockContent(type: string, title: string): any {
      const today = new Date().toISOString().split('T')[0];
      const lang = this.langService.currentLang();
      const patientName = this.user()?.name || 'Alex Johnson';

      // Localization Dictionaries for Documents
      const loc = {
          pt: {
              prescHeader: 'RECEITUÁRIO MÉDICO',
              labHeader: 'RESULTADOS LABORATORIAIS',
              invoiceHeader: 'FATURA / RECIBO',
              certHeader: 'ATESTADO MÉDICO',
              patientLabel: 'Paciente',
              doctorLabel: 'Médico',
              dateLabel: 'Data',
              sigLabel: 'Assinatura Digital',
              labLabel: 'Laboratório',
              itemsLabel: 'Itens',
              totalLabel: 'TOTAL',
              paidLabel: 'PAGO',
              analysisLabel: 'Análise',
              resultLabel: 'Resultado',
              refLabel: 'Referência',
              methodLabel: 'Metodologia: Quimiluminescência / Citometria.',
              medDirector: 'Diretor Médico',
              certBody: `Atesto para os devidos fins que o(a) Sr(a). ${patientName} foi examinado(a) hoje às 14:30h e necessita de 3 (três) dias de repouso (CID J01.9).`,
              meds: [
                  { name: 'Amoxicilina 500mg', dosage: '1 comp. a cada 8h por 7 dias' },
                  { name: 'Dipirona 1g', dosage: '1 comp. a cada 6h se houver dor' },
                  { name: 'Omeprazol 20mg', dosage: '1 comp. em jejum' }
              ],
              tests: [
                  { name: 'Hemoglobina', value: '14.2 g/dL', ref: '13.5 - 17.5' },
                  { name: 'Leucócitos', value: '6.500 /mm3', ref: '4.500 - 11.000' },
                  { name: 'Plaquetas', value: '250.000 /mm3', ref: '150.000 - 450.000' },
                  { name: 'Glicose (Jejum)', value: '85 mg/dL', ref: '70 - 99' },
                  { name: 'Colesterol Total', value: '180 mg/dL', ref: '< 190' }
              ],
              invItems: [
                  { desc: 'Consulta Telemedicina', price: 'R$ 350,00' },
                  { desc: 'Taxa de Plataforma', price: 'R$ 0,00' }
              ],
              invTotal: 'R$ 350,00'
          },
          es: {
              prescHeader: 'RECETA MÉDICA',
              labHeader: 'RESULTADOS DE LABORATORIO',
              invoiceHeader: 'FACTURA / RECIBO',
              certHeader: 'CERTIFICADO MÉDICO',
              patientLabel: 'Paciente',
              doctorLabel: 'Médico',
              dateLabel: 'Fecha',
              sigLabel: 'Firma Digital',
              labLabel: 'Laboratorio',
              itemsLabel: 'Ítems',
              totalLabel: 'TOTAL',
              paidLabel: 'PAGADO',
              analysisLabel: 'Análisis',
              resultLabel: 'Resultado',
              refLabel: 'Referencia',
              methodLabel: 'Metodología: Quimioluminiscencia / Citometría.',
              medDirector: 'Director Médico',
              certBody: `Certifico para los fines debidos que el/la Sr(a). ${patientName} fue examinado(a) hoy a las 14:30h y requiere 3 (tres) días de reposo (CIE-10 J01.9).`,
              meds: [
                  { name: 'Amoxicilina 500mg', dosage: '1 comp. cada 8h por 7 días' },
                  { name: 'Dipirona 1g', dosage: '1 comp. cada 6h si hay dolor' },
                  { name: 'Omeprazol 20mg', dosage: '1 comp. en ayunas' }
              ],
              tests: [
                  { name: 'Hemoglobina', value: '14.2 g/dL', ref: '13.5 - 17.5' },
                  { name: 'Leucocitos', value: '6.500 /mm3', ref: '4.500 - 11.000' },
                  { name: 'Plaquetas', value: '250.000 /mm3', ref: '150.000 - 450.000' },
                  { name: 'Glucosa (Ayunas)', value: '85 mg/dL', ref: '70 - 99' },
                  { name: 'Colesterol Total', value: '180 mg/dL', ref: '< 190' }
              ],
              invItems: [
                  { desc: 'Consulta Telemedicina', price: 'R$ 350,00' },
                  { desc: 'Tarifa de Plataforma', price: 'R$ 0,00' }
              ],
              invTotal: 'R$ 350,00'
          },
          en: {
              prescHeader: 'MEDICAL PRESCRIPTION',
              labHeader: 'LABORATORY RESULTS',
              invoiceHeader: 'INVOICE / RECEIPT',
              certHeader: 'MEDICAL CERTIFICATE',
              patientLabel: 'Patient',
              doctorLabel: 'Doctor',
              dateLabel: 'Date',
              sigLabel: 'Digital Signature',
              labLabel: 'Lab',
              itemsLabel: 'Items',
              totalLabel: 'TOTAL',
              paidLabel: 'PAID',
              analysisLabel: 'Analysis',
              resultLabel: 'Result',
              refLabel: 'Reference',
              methodLabel: 'Methodology: Chemiluminescence / Cytometry.',
              medDirector: 'Medical Director',
              certBody: `I certify for all legal purposes that Mr(s). ${patientName} was examined today at 14:30h and requires 3 (three) days of rest for recovery (ICD J01.9).`,
              meds: [
                  { name: 'Amoxicillin 500mg', dosage: '1 tablet every 8 hours for 7 days' },
                  { name: 'Dipyrone 1g', dosage: '1 tablet every 6 hours if pain persists' },
                  { name: 'Omeprazole 20mg', dosage: '1 tablet daily before breakfast' }
              ],
              tests: [
                  { name: 'Hemoglobin', value: '14.2 g/dL', ref: '13.5 - 17.5' },
                  { name: 'Leukocytes', value: '6,500 /mm3', ref: '4,500 - 11,000' },
                  { name: 'Platelets', value: '250,000 /mm3', ref: '150,000 - 450.000' },
                  { name: 'Glucose (Fasting)', value: '85 mg/dL', ref: '70 - 99' },
                  { name: 'Cholesterol Total', value: '180 mg/dL', ref: '< 190' }
              ],
              invItems: [
                  { desc: 'Telemedicine Consultation', price: 'R$ 350.00' },
                  { desc: 'Platform Fee', price: 'R$ 0.00' }
              ],
              invTotal: 'R$ 350.00'
          }
      };

      const texts = loc[lang] || loc['en'];
      
      if (type.includes('Prescription')) {
          return {
              header: texts.prescHeader,
              doctor: 'Dr. Sarah Smith',
              crm: 'CRM-SP 123456',
              patient: patientName,
              date: today,
              labels: { patient: texts.patientLabel, doctor: texts.doctorLabel, sig: texts.sigLabel },
              items: texts.meds,
              signature: 'Dr. Sarah Smith (Digital Sig: #9928A)'
          };
      } else if (type.includes('Exam')) {
          return {
              header: texts.labHeader,
              lab: 'Clyro Diagnostics',
              date: today,
              patient: patientName,
              labels: { lab: texts.labLabel, analysis: texts.analysisLabel, result: texts.resultLabel, ref: texts.refLabel, method: texts.methodLabel },
              tests: texts.tests
          };
      } else if (type.includes('Invoice')) {
          return {
              header: texts.invoiceHeader,
              id: title,
              date: today,
              labels: { total: texts.totalLabel, paid: texts.paidLabel },
              items: texts.invItems,
              total: texts.invTotal
          };
      } else {
          // Default / Sick Note
          return {
              header: texts.certHeader,
              content: texts.certBody,
              doctor: 'Dra. Ana Silva',
              labels: { director: texts.medDirector },
              date: today
          };
      }
  }

  // --- ADVANCED DOWNLOAD / PRINT ---

  async downloadAs(format: 'png' | 'jpg' | 'pdf') {
      const element = document.getElementById('printable-document');
      if (!element || this.isGeneratingFile()) return;

      this.isGeneratingFile.set(true);

      try {
          // Capture the element using html2canvas
          const canvas = await html2canvas(element, { 
              scale: 2, // High resolution
              useCORS: true,
              logging: false,
              backgroundColor: '#ffffff' // Ensure white background
          });

          if (format === 'pdf') {
              const imgData = canvas.toDataURL('image/png');
              const pdf = new jsPDF({
                  orientation: 'p',
                  unit: 'mm',
                  format: 'a4'
              });

              const imgProps = pdf.getImageProperties(imgData);
              const pdfWidth = pdf.internal.pageSize.getWidth();
              const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

              pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
              pdf.save(`${this.selectedDocName()}.pdf`);
          } else {
              // Image download (JPG or PNG)
              const link = document.createElement('a');
              link.download = `${this.selectedDocName()}.${format}`;
              link.href = canvas.toDataURL(`image/${format === 'jpg' ? 'jpeg' : 'png'}`);
              link.click();
          }
      } catch (error) {
          console.error('Error generating file:', error);
          alert('Could not generate document preview.');
      } finally {
          this.isGeneratingFile.set(false);
      }
  }

  printCurrentDoc() {
      const content = document.getElementById('printable-document');
      if (!content) return;

      // Create a hidden iframe or new window for printing
      const printWindow = window.open('', '', 'height=600,width=800');
      if (printWindow) {
          printWindow.document.write('<html><head><title>Clyro Med Print</title>');
          // Include Tailwind via CDN for styling in the print window
          printWindow.document.write('<script src="https://cdn.tailwindcss.com"></script>'); 
          printWindow.document.write('</head><body class="p-8 bg-white text-black">');
          printWindow.document.write(content.innerHTML);
          printWindow.document.write('</body></html>');
          printWindow.document.close();
          
          // Wait for resources to load then print
          printWindow.focus();
          setTimeout(() => {
              printWindow.print();
              printWindow.close();
          }, 1000);
      }
  }

  // --- UPLOAD LOGIC ---
  onUploadRecord(event: Event) {
      const input = event.target as HTMLInputElement;
      if (input.files && input.files.length > 0) {
          const file = input.files[0];
          // Mock adding to list
          const newDoc: RecordDoc = {
              id: Date.now(),
              date: new Date().toISOString().split('T')[0],
              type: 'Patient Upload',
              doctor: 'Self',
              fileUrl: file.name
          };
          
          this.records.update(prev => [newDoc, ...prev]);
          
          // Auto-open the uploaded file to show it works
          setTimeout(() => {
              this.openRecordViewer(file.name, 'Patient Upload');
          }, 500);
      }
  }

  goToPlans() {
      this.showGamificationUpsell.set(false);
      this.navigateToPlans.emit();
  }

  redeem(reward: Reward) {
      if (this.totalPoints() < reward.cost) {
          alert("Insufficient Points!"); 
          return;
      }
      if (this.isPremium()) {
          const confirm = window.confirm(`Redeem ${this.t()[reward.titleKey]} for ${reward.cost} points?`);
          if (confirm) {
              alert('Voucher sent to your email!');
          }
      } else {
          this.showGamificationUpsell.set(true);
      }
  }

  closeUpsell() {
      this.showGamificationUpsell.set(false);
  }

  getUpsellMessage() {
      return this.t().clubUpsellMsg.replace('{{points}}', this.totalPoints().toString());
  }

  renderChart() {
    if (!this.statsChart) return;
    const element = this.statsChart.nativeElement;
    d3.select(element).selectAll('*').remove();

    const width = element.offsetWidth;
    const height = 200;
    const margin = { top: 20, right: 20, bottom: 30, left: 40 };

    const data = [
      { month: 'Jan', score: 65 },
      { month: 'Feb', score: 70 },
      { month: 'Mar', score: 68 },
      { month: 'Apr', score: 75 },
      { month: 'May', score: 82 },
      { month: 'Jun', score: 88 }
    ];

    const svg = d3.select(element)
      .append('svg')
      .attr('width', width)
      .attr('height', height)
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3.scaleBand()
      .range([0, width - margin.left - margin.right])
      .domain(data.map(d => d.month))
      .padding(0.2);

    const y = d3.scaleLinear()
      .domain([0, 100])
      .range([height - margin.top - margin.bottom, 0]);

    svg.selectAll('rect')
      .data(data)
      .enter()
      .append('rect')
      .attr('x', d => x(d.month)!)
      .attr('y', d => y(d.score))
      .attr('width', x.bandwidth())
      .attr('height', d => height - margin.top - margin.bottom - y(d.score))
      .attr('fill', '#00F0FF')
      .attr('rx', 4)
      .attr('opacity', 0.8)
      .on('mouseover', function() { d3.select(this).attr('opacity', 1); })
      .on('mouseout', function() { d3.select(this).attr('opacity', 0.8); });

    svg.append('g')
      .attr('transform', `translate(0,${height - margin.top - margin.bottom})`)
      .call(d3.axisBottom(x).tickSize(0))
      .select('.domain').remove();

    svg.append('g')
      .call(d3.axisLeft(y).ticks(5))
      .select('.domain').remove();
    
    svg.selectAll('text')
       .style('fill', 'rgba(255,255,255,0.6)')
       .style('font-family', 'Poppins')
       .style('font-size', '10px');
  }
}
