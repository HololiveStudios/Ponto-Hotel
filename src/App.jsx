import React, { useState, useEffect } from 'react';
import { Clock, User, Calendar, LogIn, LogOut, History, Fingerprint, Shield, MapPin } from 'lucide-react';
import { auth, db } from './firebase';
import { 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged 
} from 'firebase/auth';
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  onSnapshot,
  orderBy
} from 'firebase/firestore';

const PontoDigitalSystem = () => {
  const [user, setUser] = useState(null);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [timeRecords, setTimeRecords] = useState([]);
  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [activeTab, setActiveTab] = useState('ponto');
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [hasStoredCredential, setHasStoredCredential] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, u => {
      setUser(u);
      if (!u) {
        setTimeRecords([]);
        setHasStoredCredential(false);
      } else {
        checkStoredCredentials();
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, 'timeRecords'),
      where('userId', '==', user.uid),
      orderBy('timestamp', 'desc')
    );
    const unsub = onSnapshot(q, snap => {
      const recs = [];
      snap.forEach(d => recs.push({ id: d.id, ...d.data() }));
      setTimeRecords(recs);
    });
    return () => unsub();
  }, [user]);

  useEffect(() => {
    checkBiometricSupport();
  }, []);

  const checkBiometricSupport = async () => {
    if (window.PublicKeyCredential && 
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      try {
        const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        setBiometricAvailable(available);
      } catch (error) {
        setBiometricAvailable(false);
      }
    }
  };

  const checkStoredCredentials = async () => {
    if (!biometricAvailable || !user) return;
    
    try {
      const credentialIds = JSON.parse(localStorage.getItem(`credentials_${user.uid}`) || '[]');
      setHasStoredCredential(credentialIds.length > 0);
    } catch (error) {
      setHasStoredCredential(false);
    }
  };

  const handleLogin = async () => {
    try {
      await signInWithEmailAndPassword(auth, loginData.email, loginData.password);
      setLoginData({ email: '', password: '' });
    } catch (error) {
      alert('Credenciais inválidas!');
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setActiveTab('ponto');
  };

  const getTodayRecords = () => {
    const today = new Date().toLocaleDateString('pt-BR');
    return timeRecords.filter(r => r.date === today);
  };

  const registerBiometricCredential = async () => {
    if (!biometricAvailable) return false;

    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      
      const userId = new TextEncoder().encode(user.uid);
      
      const publicKeyCreationOptions = {
        challenge: challenge,
        rp: {
          name: "Ponto Digital",
          id: window.location.hostname,
        },
        user: {
          id: userId,
          name: user.email,
          displayName: user.email,
        },
        pubKeyCredParams: [{alg: -7, type: "public-key"}],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required"
        },
        timeout: 60000,
        attestation: "direct"
      };

      const credential = await navigator.credentials.create({
        publicKey: publicKeyCreationOptions
      });

      if (credential) {
        const credentialIds = JSON.parse(localStorage.getItem(`credentials_${user.uid}`) || '[]');
        credentialIds.push(Array.from(new Uint8Array(credential.rawId)));
        localStorage.setItem(`credentials_${user.uid}`, JSON.stringify(credentialIds));
        setHasStoredCredential(true);
        return true;
      }
    } catch (error) {
      if (error.name !== 'NotAllowedError') {
        console.error('Erro ao registrar biometria:', error);
      }
    }
    return false;
  };

  const requestDeviceAuthentication = async () => {
    return new Promise(async (resolve, reject) => {
      if (!biometricAvailable) {
        const password = prompt('Digite sua senha para confirmar:');
        if (!password) {
          reject(new Error('Autenticação cancelada'));
          return;
        }
        
        signInWithEmailAndPassword(auth, user.email, password)
          .then(() => resolve(true))
          .catch(() => reject(new Error('Senha incorreta')));
        return;
      }

      if (!hasStoredCredential) {
        const shouldRegister = confirm('Nenhuma biometria registrada. Deseja registrar agora?');
        if (shouldRegister) {
          const registered = await registerBiometricCredential();
          if (!registered) {
            reject(new Error('Falha ao registrar biometria'));
            return;
          }
        } else {
          reject(new Error('Registro de biometria cancelado'));
          return;
        }
      }

      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      
      const credentialIds = JSON.parse(localStorage.getItem(`credentials_${user.uid}`) || '[]');
      const allowCredentials = credentialIds.map(id => ({
        type: 'public-key',
        id: new Uint8Array(id)
      }));
      
      const publicKeyOptions = {
        challenge: challenge,
        timeout: 60000,
        userVerification: 'required',
        allowCredentials: allowCredentials
      };

      navigator.credentials.get({ publicKey: publicKeyOptions })
        .then((credential) => {
          if (credential) {
            resolve(true);
          } else {
            reject(new Error('Autenticação biométrica falhou'));
          }
        })
        .catch((error) => {
          if (error.name === 'NotAllowedError') {
            reject(new Error('Autenticação cancelada'));
          } else {
            const password = prompt('Biometria falhou. Digite sua senha:');
            if (!password) {
              reject(new Error('Autenticação cancelada'));
              return;
            }
            
            signInWithEmailAndPassword(auth, user.email, password)
              .then(() => resolve(true))
              .catch(() => reject(new Error('Senha incorreta')));
          }
        });
    });
  };

  const getCurrentLocation = () => {
    return new Promise((resolve) => {
      if (!navigator.geolocation) {
        resolve({ latitude: null, longitude: null, error: 'Geolocalização não suportada' });
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (position) => {
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy
          });
        },
        (error) => {
          resolve({
            latitude: null,
            longitude: null,
            error: error.message
          });
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 60000
        }
      );
    });
  };

  const registerTimePoint = async (type) => {
    try {
      const today = getTodayRecords();
      const lastRecord = today[0];
      
      if (lastRecord && lastRecord.type === type) {
        alert(`Você já registrou ${type} hoje às ${lastRecord.time}`);
        return;
      }

      await requestDeviceAuthentication();
      
      const location = await getCurrentLocation();
      const now = new Date();
      
      const recordData = {
        userId: user.uid,
        type,
        timestamp: now.toISOString(),
        date: now.toLocaleDateString('pt-BR'),
        time: now.toLocaleTimeString('pt-BR'),
        location: JSON.stringify(location),
        deviceInfo: {
          userAgent: navigator.userAgent,
          platform: navigator.platform,
          timestamp: Date.now()
        }
      };

      await addDoc(collection(db, 'timeRecords'), recordData);
      
      alert(`${type.charAt(0).toUpperCase() + type.slice(1)} registrada com sucesso!`);
      
    } catch (error) {
      alert(`Erro: ${error.message}`);
    }
  };

  const formatTime = d => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const formatDate = d => d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  if (!user) return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-600 to-purple-700 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="bg-indigo-100 rounded-full w-20 h-20 flex items-center justify-center mx-auto mb-4">
            <Clock className="w-10 h-10 text-indigo-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-800 mb-1">Ponto Digital</h1>
          <p className="text-gray-500 text-sm">Entre para registrar seu ponto</p>
        </div>
        <div className="space-y-4">
          <div>
            <input 
              type="email" 
              value={loginData.email} 
              onChange={e=>setLoginData({ ...loginData, email: e.target.value })} 
              className="w-full px-4 py-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-lg" 
              placeholder="E-mail" 
              required 
            />
          </div>
          <div>
            <input 
              type="password" 
              value={loginData.password} 
              onChange={e=>setLoginData({ ...loginData, password: e.target.value })} 
              className="w-full px-4 py-4 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-lg" 
              placeholder="Senha" 
              required 
            />
          </div>
          <button 
            onClick={handleLogin} 
            className="w-full bg-indigo-600 text-white py-4 rounded-xl hover:bg-indigo-700 font-semibold text-lg shadow-lg transition-all"
          >
            Entrar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="px-4 py-3">
          <div className="flex justify-between items-center mb-3">
            <div className="flex items-center space-x-3">
              <div className="bg-indigo-100 rounded-lg p-2">
                <Clock className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-gray-800">Ponto Digital</h1>
                <p className="text-xs text-gray-500">{user.email}</p>
              </div>
            </div>
            <button 
              onClick={handleLogout} 
              className="flex items-center space-x-2 px-3 py-2 bg-red-50 text-red-600 rounded-lg text-sm"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair</span>
            </button>
          </div>
          
          <div className="flex bg-gray-100 rounded-lg p-1">
            <button 
              onClick={()=>setActiveTab('ponto')} 
              className={`flex-1 py-2 px-4 text-sm font-medium rounded-md transition-all ${activeTab==='ponto'?'bg-white text-indigo-600 shadow-sm':'text-gray-600'}`}
            >
              Registrar
            </button>
            <button 
              onClick={()=>setActiveTab('historico')} 
              className={`flex-1 py-2 px-4 text-sm font-medium rounded-md transition-all ${activeTab==='historico'?'bg-white text-indigo-600 shadow-sm':'text-gray-600'}`}
            >
              Histórico
            </button>
          </div>
        </div>
      </header>
      
      <div className="p-4 pb-6">        
        {activeTab==='ponto'&&(
          <div className="space-y-4">
            <div className="bg-white rounded-2xl shadow-sm p-6 text-center">
              <div className="mb-6">
                <div className="text-4xl font-mono font-bold text-gray-800 mb-1">{formatTime(currentTime)}</div>
                <div className="text-sm text-gray-500 capitalize">{formatDate(currentTime)}</div>
              </div>
              
              <div className="grid grid-cols-2 gap-3 mb-4">
                <button 
                  onClick={()=>registerTimePoint('entrada')} 
                  className="bg-green-500 text-white py-4 rounded-xl hover:bg-green-600 font-semibold flex flex-col items-center justify-center space-y-2 shadow-lg active:scale-95 transition-all"
                >
                  <LogIn className="w-6 h-6"/>
                  <span>Entrada</span>
                </button>
                <button 
                  onClick={()=>registerTimePoint('saida')} 
                  className="bg-red-500 text-white py-4 rounded-xl hover:bg-red-600 font-semibold flex flex-col items-center justify-center space-y-2 shadow-lg active:scale-95 transition-all"
                >
                  <LogOut className="w-6 h-6"/>
                  <span>Saída</span>
                </button>
              </div>
              
              <div className="flex items-center justify-center space-x-2 text-xs text-gray-400">
                {biometricAvailable ? (
                  <>
                    <Fingerprint className="w-3 h-3" />
                    <span>Protegido por biometria</span>
                  </>
                ) : (
                  <>
                    <Shield className="w-3 h-3" />
                    <span>Autenticação por senha</span>
                  </>
                )}
              </div>
            </div>
            
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center space-x-2">
                <Calendar className="w-5 h-5 text-indigo-600"/>
                <span>Hoje</span>
              </h3>
              <div className="space-y-2">
                {getTodayRecords().length>0?getTodayRecords().map(r=>(
                  <div key={r.id} className={`flex justify-between items-center p-4 rounded-xl ${r.type==='entrada'?'bg-green-50 border border-green-100':'bg-red-50 border border-red-100'}`}>
                    <div className="flex items-center space-x-3">
                      <div className={`p-2 rounded-full ${r.type==='entrada'?'bg-green-100':'bg-red-100'}`}>
                        {r.type==='entrada'?<LogIn className="w-4 h-4 text-green-600"/>:<LogOut className="w-4 h-4 text-red-600"/>}
                      </div>
                      <span className="capitalize font-medium text-gray-700">{r.type}</span>
                    </div>
                    <span className="text-sm font-mono font-semibold text-gray-600">{r.time}</span>
                  </div>
                )):(
                  <div className="text-center py-8 text-gray-400">
                    <Clock className="w-12 h-12 mx-auto mb-3 opacity-30"/>
                    <p className="text-sm">Nenhum registro hoje</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
        
        {activeTab==='historico'&&(
          <div className="bg-white rounded-2xl shadow-sm">
            <div className="p-6 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-800 flex items-center space-x-2">
                <History className="w-5 h-5 text-indigo-600"/>
                <span>Histórico</span>
              </h3>
            </div>
            <div className="p-4">
              {timeRecords.length>0?timeRecords.map((r, index)=>(
                <div key={r.id} className={`flex justify-between items-center p-4 rounded-xl hover:bg-gray-50 ${index < timeRecords.length - 1 ? 'mb-2' : ''}`}>
                  <div className="flex items-center space-x-3">
                    <div className={`p-2 rounded-full ${r.type==='entrada'?'bg-green-100':'bg-red-100'}`}>
                      {r.type==='entrada'?<LogIn className="w-4 h-4 text-green-600"/>:<LogOut className="w-4 h-4 text-red-600"/>}
                    </div>
                    <div>
                      <div className="font-medium capitalize text-gray-700">{r.type}</div>
                      <div className="text-xs text-gray-400">{r.date}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-semibold text-gray-600">{r.time}</div>
                  </div>
                </div>
              )):(
                <div className="text-center py-12 text-gray-400">
                  <History className="w-16 h-16 mx-auto mb-4 opacity-30"/>
                  <p>Nenhum registro</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PontoDigitalSystem;