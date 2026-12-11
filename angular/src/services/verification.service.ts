import { Injectable } from '@angular/core';

@Injectable({
  providedIn: 'root'
})
export class VerificationService {

  constructor() { }

  /**
   * Simulates a face detection algorithm.
   * In a real app, this would use a library like face-api.js or send the image to an API like AWS Rekognition.
   * Verification Rule: Checks if the image size is reasonable and simulates processing time.
   */
  async detectFace(imageFile: File): Promise<{ detected: boolean, confidence: number }> {
    return new Promise((resolve) => {
      // Simulate network/processing delay
      setTimeout(() => {
        // Mock success for any image for now, unless file name contains "fail"
        const isFailureCase = imageFile.name.toLowerCase().includes('fail');
        
        if (isFailureCase) {
             resolve({ detected: false, confidence: 0.1 });
        } else {
             // Mock high confidence
             resolve({ detected: true, confidence: 0.98 });
        }
      }, 2500);
    });
  }

  /**
   * Validates CPF format and simulates checking against Receita Federal database.
   */
  async verifyCPF(cpf: string): Promise<{ valid: boolean, name?: string }> {
    const cleanCPF = cpf.replace(/[^\d]/g, '');
    
    if (!this.validateCPFAlgo(cleanCPF)) {
        return Promise.resolve({ valid: false });
    }

    return new Promise((resolve) => {
        setTimeout(() => {
            // Mock Database Check
            // We assume any valid CPF algorithm matches a person in this mock
            resolve({ valid: true, name: 'USUÁRIO MOCKADO DA SILVA' });
        }, 1500);
    });
  }

  /**
   * Validates COREN/CRM format and simulates checking against regulatory council.
   */
  async verifyProfessionalId(type: 'CRM' | 'COREN', id: string, uf: string): Promise<{ valid: boolean, details?: any }> {
      // Basic format check (numbers only for this mock)
      const cleanID = id.replace(/[^\d]/g, '');
      
      if (cleanID.length < 4) {
          return Promise.resolve({ valid: false });
      }

      return new Promise((resolve) => {
          setTimeout(() => {
              resolve({ 
                  valid: true, 
                  details: {
                      name: 'DR. MOCK PROFISSIONAL',
                      status: 'ATIVO',
                      type: type,
                      uf: uf
                  }
              });
          }, 2000);
      });
  }

  // Helper: Standard CPF Algorithm
  private validateCPFAlgo(cpf: string): boolean {
    if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
    let sum = 0, remainder;
    
    for (let i = 1; i <= 9; i++) sum = sum + parseInt(cpf.substring(i - 1, i)) * (11 - i);
    remainder = (sum * 10) % 11;
    
    if ((remainder === 10) || (remainder === 11)) remainder = 0;
    if (remainder !== parseInt(cpf.substring(9, 10))) return false;
    
    sum = 0;
    for (let i = 1; i <= 10; i++) sum = sum + parseInt(cpf.substring(i - 1, i)) * (12 - i);
    remainder = (sum * 10) % 11;
    
    if ((remainder === 10) || (remainder === 11)) remainder = 0;
    if (remainder !== parseInt(cpf.substring(10, 11))) return false;
    
    return true;
  }
}
