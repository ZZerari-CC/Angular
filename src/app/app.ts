import { Component, ElementRef, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';

const PROXY = "https://corsproxy.io/?";

const STAGE_PRESETS: Record<string, any[]> = {
  standard: ['intro', 'documentCapture', { name: 'faceCapture', options: { mode: 'video' } }, 'completion'],
  docOnly: ['intro', 'documentCapture', 'completion'],
  faceOnly: ['intro', { name: 'faceCapture', options: { mode: 'video' } }, 'completion'],
  full: ['intro', 'userConsentCapture', 'documentCapture', { name: 'faceCapture', options: { mode: 'video' } }, 'poaCapture', 'completion']
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrls: ['./app.css']
})
export class AppComponent {
  @ViewChild('mountContainer', { static: true }) mountContainer!: ElementRef<HTMLDivElement>;

  apiKey = '';
  version = '1.5.1';
  clientId = '';
  workflowId = '';
  stagePreset = 'standard';
  isWorkflowMode = false;
  isLoading = false;
  isLoadingClients = false;
  error = '';
  clients: any[] = [];
  workflows: any[] = [];
  private complyCubeInstance: any = null;
  private fetchTimeout: any = null;

  // Called every time apiKey changes via ngModel
  onApiKeyChange() {
    this.clients = [];
    this.clientId = '';
    this.workflows = [];
    this.workflowId = '';
    this.error = '';

    if (!this.apiKey.trim()) return;

    // Debounced fetch
    clearTimeout(this.fetchTimeout);
    this.fetchTimeout = setTimeout(() => {
      this.fetchClients();
    }, 600);
  }

  async fetchClients() {
    if (!this.apiKey.trim()) return;
    this.isLoadingClients = true;
    try {
      const res = await fetch(`${PROXY}https://api-dev.ccverify.xyz/v1/clients`, {
        headers: { Authorization: this.apiKey.trim() }
      });
      if (!res.ok) throw new Error('Invalid API key or network error');
      const json = await res.json();
      this.clients = json.data || json.items || [];
    } catch (err: any) {
      this.error = 'Failed to load clients: ' + err.message;
      this.clients = [];
    } finally {
      this.isLoadingClients = false;
    }
  }

  async fetchWorkflows() {
    if (!this.apiKey.trim()) return;
    try {
      const res = await fetch(`${PROXY}https://api-dev.ccverify.xyz/v1/workflowTemplates`, {
        headers: { Authorization: this.apiKey.trim() }
      });
      if (!res.ok) throw new Error('Failed to load workflows');
      const json = await res.json();
      const items = json.data || json.items || [];
      this.workflows = items.filter((w: any) => w.status === 'active');
    } catch (err: any) {
      this.error = 'Workflows: ' + err.message;
    }
  }

  async generateToken() {
    if (!this.clientId) throw new Error('Select a client');
    const res = await fetch(`${PROXY}https://api-dev.ccverify.xyz/v1/tokens`, {
      method: 'POST',
      headers: {
        Authorization: this.apiKey.trim(),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        clientId: this.clientId,
        referrer: "*://*/*"
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Token generation failed');
    }
    const data = await res.json();
    return data.token;
  }

  async loadSdk() {
    const scriptUrl = this.version === 'v1'
      ? 'https://assets.ccverify.xyz/web-sdk/v1/complycube.min.js'
      : `https://assets.ccverify.xyz/web-sdk/version/${this.version}/complycube.min.js`;
    const cssUrl = this.version === 'v1'
      ? 'https://assets.ccverify.xyz/web-sdk/v1/style.css'
      : `https://assets.ccverify.xyz/web-sdk/version/${this.version}/style.css`;

    document.querySelectorAll('script[src*="complycube"], link[href*="ccverify"]').forEach(el => el.remove());

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = cssUrl;
    document.head.appendChild(link);

    return new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = scriptUrl;
      script.onload = () => setTimeout(resolve, 150);
      script.onerror = () => reject(new Error('SDK failed to load'));
      document.head.appendChild(script);
    });
  }

  async startVerification() {
    if (!this.apiKey || !this.clientId) return;
    this.isLoading = true;
    this.error = '';

    try {
      this.mountContainer.nativeElement.innerHTML = `<div class="spinner">Loading SDK v${this.version}...</div>`;
      await this.loadSdk();
      const token = await this.generateToken();

      this.mountContainer.nativeElement.innerHTML = '';

      const options: any = {
        token,
        containerId: 'complycube-mount',
        onComplete: () => {
          alert('Verification completed successfully!');
          this.complyCubeInstance = null;
        },
        onModalClose: () => {
          this.complyCubeInstance?.unmount?.();
          this.complyCubeInstance = null;
          this.mountContainer.nativeElement.innerHTML = `<p style="text-align:center;padding:3rem;color:#666">Verification cancelled</p>`;
        },
        onError: (e: any) => {
          this.error = 'SDK Error: ' + e.message;
          this.complyCubeInstance = null;
        }
      };

      if (this.isWorkflowMode && this.workflowId) {
        options.workflowTemplateId = this.workflowId;
      } else {
        options.stages = STAGE_PRESETS[this.stagePreset];
      }

      this.complyCubeInstance = (window as any).ComplyCube.mount(options);
    } catch (err: any) {
      this.error = err.message;
    } finally {
      this.isLoading = false;
    }
  }

  onModeChange() {
    if (this.isWorkflowMode) {
      this.fetchWorkflows();
    } else {
      this.workflows = [];
      this.workflowId = '';
    }
  }
}