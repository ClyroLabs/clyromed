import 'package:flutter/material.dart';

void main() {
  runApp(const ClyroMedApp());
}

class ClyroMedApp extends StatelessWidget {
  const ClyroMedApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Clyro Med Patient',
      theme: ThemeData(
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFF10b981), // emerald-500
          surface: Color(0xFF000000),
        ),
        useMaterial3: true,
      ),
      home: const PatientDashboard(),
    );
  }
}

class PatientDashboard extends StatelessWidget {
  const PatientDashboard({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Clyro Med - Triagem'),
        backgroundColor: Colors.transparent,
        elevation: 0,
      ),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(Icons.favorite, color: Colors.redAccent, size: 64),
            const SizedBox(height: 24),
            const Text(
              'Pipeline rPPG (Mock Engine)',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: () {
                // TODO: Trigger rPPG pipeline
              },
              child: const Text('Iniciar Check-in de Sinais Vitais'),
            ),
          ],
        ),
      ),
    );
  }
}
